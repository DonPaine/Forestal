import React, { useState, useEffect } from 'react';
import { FileDown, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { collection, query, orderBy, onSnapshot, doc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { FactorType } from '../types';
import { fmtN, fmtDate } from '../utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface ListadoScreenProps {
  factores: Record<string, FactorType>;
  isAdmin: boolean;
}

export default function ListadoScreen({ factores, isAdmin }: ListadoScreenProps) {
  const [registros, setRegistros] = useState<any[]>([]);
  const [range, setRange] = useState<'day' | 'week' | 'month' | 'all' | 'custom'>('day');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const FACTORES = factores;

  useEffect(() => {
    const q = query(collection(db, 'registros'), orderBy('creado_en', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setRegistros(data);
    }, (error) => {
       handleFirestoreError(error, OperationType.LIST, 'registros');
    });
    return () => unsub();
  }, []);

  const getFilteredRegistros = () => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const getStartOfWeek = () => {
      const d = new Date(now);
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      const start = new Date(d.setDate(diff));
      return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    };

    const getStartOfMonth = () => {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    };

    let filtered = registros;

    if (range === 'day') filtered = registros.filter(r => r.fecha === todayStr);
    else if (range === 'week') {
      const start = getStartOfWeek();
      filtered = registros.filter(r => r.fecha >= start);
    }
    else if (range === 'month') {
      const start = getStartOfMonth();
      filtered = registros.filter(r => r.fecha >= start);
    }
    else if (range === 'custom') {
      filtered = registros.filter(r => {
        const afterStart = customStart ? r.fecha >= customStart : true;
        const beforeEnd = customEnd ? r.fecha <= customEnd : true;
        return afterStart && beforeEnd;
      });
    }

    // Role Restriction: Operators only see Today and Yesterday
    if (!isAdmin) {
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
      return filtered.filter(r => r.fecha === todayStr || r.fecha === yesterdayStr);
    }

    return filtered;
  };

  const filteredRegistros = getFilteredRegistros();
  const totalVolume = filteredRegistros.reduce((sum, r) => sum + (r.metros_cubicos || 0), 0);
  const today = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

  const exportCSV = () => {
    const headers = ['Guía', 'Fecha', 'Especie', 'Clasificación', 'Modo', 'M3', 'MR', 'Transporte', 'Conductor'];
    if (isAdmin) headers.push('Valor');
    
    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      return `"${String(val).replace(/"/g, '""')}"`;
    };

    const rows = filteredRegistros.map(r => {
      const row = [
        escapeCsv(r.numero_guia),
        escapeCsv(fmtDate(r.fecha)),
        escapeCsv(FACTORES[r.especieMedida as keyof typeof FACTORES]?.label || (r.especieMedida === 'pin-265' ? 'Pino 2,65 m' : r.especieMedida)),
        escapeCsv(r.clasificacion),
        escapeCsv(r.modo_medicion === 'm3_directo' ? 'm3 directo' : 'mr'),
        escapeCsv(r.metros_cubicos?.toString().replace('.', ',')),
        escapeCsv(r.metros_ruma ? r.metros_ruma.toString().replace('.', ',') : ''),
        escapeCsv(r.empresa_transporte),
        escapeCsv(r.conductor)
      ];
      if (isAdmin) row.push(escapeCsv(r.valor_total));
      return row.join(';');
    });
    
    const csvContent = "\uFEFF" + [headers.map(escapeCsv).join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `registros_${range}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportPDF = (view: boolean = false) => {
    const doc = new jsPDF('landscape');
    
    doc.setFontSize(16);
    doc.text(`Registros Forestales (${range.toUpperCase()}) - ${today}`, 14, 15);
    
    doc.setFontSize(10);
    doc.text(`Total Registros: ${filteredRegistros.length}  |  Volumen Total: ${fmtN(totalVolume.toFixed(2))} m3`, 14, 22);

    const headers = [['Guía', 'Fecha', 'Especie', 'Clase', 'Modo', 'MR', 'M3', 'Transporte', 'Conductor']];
    if (isAdmin) headers[0].push('Valor');

    const data = filteredRegistros.map(r => {
      const especieName = FACTORES[r.especieMedida as keyof typeof FACTORES]?.label || (r.especieMedida === 'pin-265' ? 'Pino 2,65 m' : r.especieMedida) || '';
      const row = [
        r.numero_guia || '',
        fmtDate(r.fecha) || '',
        especieName,
        r.clasificacion || '',
        r.modo_medicion === 'm3_directo' ? 'm3 directo' : 'mr',
        r.metros_ruma ? fmtN(r.metros_ruma.toFixed(3)) : '-',
        fmtN(r.metros_cubicos?.toFixed(2) || '0'),
        r.empresa_transporte || '',
        r.conductor || ''
      ];
      if (isAdmin) row.push(r.valor_total ? `$${Math.round(r.valor_total).toLocaleString('es-CL')}` : '-');
      return row;
    });

    autoTable(doc, {
      head: headers,
      body: data,
      startY: 28,
      theme: 'striped',
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [46, 125, 50], textColor: 255 }
    });

    if (view) {
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      const newWindow = window.open(url, '_blank');
      if (!newWindow) {
        alert("Por favor, permita las ventanas emergentes para visualizar el PDF.");
      }
    } else {
      doc.save(`registros_${range}_${new Date().toISOString().split('T')[0]}.pdf`);
    }
  };

  return (
    <div className="screen fade-in">
      <div className="day-hdr" style={{ marginBottom: '8px' }}>
        <span style={{ textTransform: 'capitalize' }}>
          {range === 'day' ? today : range === 'week' ? 'Esta Semana' : range === 'month' ? 'Este Mes' : range === 'all' ? 'Historial Completo' : `Intervalo ${customStart} a ${customEnd}`}
        </span>
        <span style={{ fontWeight: 500, color: 'var(--gt)', fontFamily: 'var(--fm)' }}>{fmtN(totalVolume.toFixed(1))} m³</span>
      </div>

      <div style={{ display: 'flex', gap: '4px', marginBottom: '10px', background: '#e2e8f0', padding: '3px', borderRadius: '8px' }}>
        {(isAdmin ? ['day', 'week', 'month', 'all', 'custom'] : ['day']).map(r => (
          <button 
            key={r}
            onClick={() => setRange(r as any)}
            style={{ 
              flex: 1, 
              padding: '8px 4px', 
              fontSize: '11px', 
              border: 'none', 
              borderRadius: '6px', 
              cursor: 'pointer',
              background: range === r ? '#fff' : 'transparent',
              color: range === r ? 'var(--gb)' : 'var(--t3)',
              fontWeight: range === r ? 600 : 400,
              boxShadow: range === r ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
              transition: 'all 0.2s'
            }}
          >
            {r === 'day' ? 'Hoy' : r === 'week' ? 'Semana' : r === 'month' ? 'Mes' : r === 'all' ? 'Todo' : 'Intervalo'}
          </button>
        ))}
      </div>

      {range === 'custom' && isAdmin && (
        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', background: 'var(--bg)', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: '10px', color: 'var(--t2)', display: 'block', marginBottom: '4px', fontWeight: 600 }}>Desde</label>
            <input 
              type="date" 
              value={customStart} 
              onChange={(e) => setCustomStart(e.target.value)} 
              style={{ width: '100%', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: '10px', color: 'var(--t2)', display: 'block', marginBottom: '4px', fontWeight: 600 }}>Hasta</label>
            <input 
              type="date" 
              value={customEnd} 
              onChange={(e) => setCustomEnd(e.target.value)} 
              style={{ width: '100%', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
            />
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--t2)', marginBottom: '5px' }}>
        <span>{filteredRegistros.length} registros</span><span></span>
      </div>
      <div className="prog-wrap"><div className="prog-bar" style={{ width: '100%' }}></div></div>

      <div className="card">
        {filteredRegistros.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '20px', color: 'var(--t2)', fontSize: '13px' }}>Aún no hay registros en este periodo.</div>
        ) : (
          filteredRegistros.map((r, i) => {
            const clColor = r.clasificacion === 'podado' ? 'cl-pod' : r.clasificacion === 'pulpable' ? 'cl-pul' : r.clasificacion === 'aserrable' ? 'cl-ase' : 'cl-reg';
            
            return (
              <Row 
                key={r.id} 
                isAdmin={isAdmin}
                item={{
                  id: `#${r.numero_guia}`, 
                  meta: `${fmtDate(r.fecha)} · ${r.empresa_transporte}`, 
                  tipo: r.modo_medicion === 'm3_directo' ? 'm3 directo' : 'Solo MR', 
                  m3: fmtN(r.metros_cubicos.toFixed(2)), 
                  mr: r.metros_ruma ? fmtN(r.metros_ruma.toFixed(3)) : '—', 
                  state: 'Sincronizado',
                  sp: FACTORES[r.especieMedida as keyof typeof FACTORES]?.label || (r.especieMedida === 'pin-265' ? 'Pino 2,65 m' : r.especieMedida) || '',
                  cl: clColor,
                  clName: r.clasificacion,
                  predio: r.predio,
                  raw: r
                }} 
                isLast={i === filteredRegistros.length - 1} 
              />
            );
          })
        )}
      </div>

      <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
        <button className="btn-s" onClick={exportCSV} style={{ flex: 1 }}>
          <FileDown size={16} /> Exportar CSV
        </button>
        <button className="btn-s" onClick={() => exportPDF(true)} style={{ flex: 1 }}>
          <FileDown size={16} /> Ver PDF
        </button>
        <button className="btn-s" onClick={() => exportPDF(false)} style={{ flex: 1 }}>
          <FileDown size={16} /> Exportar PDF
        </button>
      </div>
    </div>
  );
}

interface RowProps {
  item: any;
  isLast?: boolean;
  isAdmin: boolean;
}

const Row: React.FC<RowProps> = ({ item, isLast = false, isAdmin }) => {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="row" style={{ cursor: 'pointer', ...(isLast ? { borderBottom: 'none' } : {}) }} onClick={() => setExpanded(!expanded)}>
      <div style={{ display: 'flex', width: '100%', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span className="guia-num">{item.id}</span>
            <span className="sp" style={{ background: '#e2e8f0', color: '#475569' }}>{item.sp || 'Pino 2,65'}</span>
            <span className={`cl ${item.cl || 'cl-reg'}`}>{item.clName || 'Regular'}</span>
          </div>
          <div className="row-meta">{item.meta}</div>
          <div className="row-meta">
            {item.predio || 'Chacay'} · {item.tipo === 'm³ directo' ? <span style={{ color: 'var(--bt)' }}>m³ directo</span> : item.tipo}
          </div>
        </div>
        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <div className="row-m3">{item.m3} m³</div>
          <div className="row-mr">{item.mr} mr</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
            <span className={`badge ${item.state === 'Sincronizado' ? 'b-green' : 'b-amber'}`}>
              {item.state}
            </span>
            <span style={{ color: 'var(--t3)' }}>
              {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
          </div>
        </div>
      </div>
      {expanded && item.raw && (
        <div style={{ 
          marginTop: '12px', 
          paddingTop: '12px',
          borderTop: '1px solid var(--border)',
          fontSize: '13px', 
          color: 'var(--t2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--t3)' }}>Fecha</span>
              <span style={{ fontWeight: 500, color: 'var(--t1)' }}>{item.raw.fecha ? item.raw.fecha.split('-').reverse().join('/') : '-'}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--t3)' }}>Predio</span>
              <span style={{ fontWeight: 500, color: 'var(--t1)' }}>{item.raw.predio || 'Faena Automática'}</span>
            </div>
            {isAdmin && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--t3)' }}>Precio mt³ / mr</span>
                  <span style={{ fontWeight: 500, color: 'var(--t1)' }}>${item.raw.precio_m3?.toLocaleString('es-CL') || '-'}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--t3)' }}>Valor Total</span>
                  <span style={{ fontWeight: 600, color: 'var(--bt)' }}>${item.raw.valor_total?.toLocaleString('es-CL') || '-'}</span>
                </div>
              </>
            )}
          </div>
          {item.raw.observaciones && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '10px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--t3)' }}>Observaciones</span>
              <span style={{ color: 'var(--t1)', fontStyle: 'italic' }}>"{item.raw.observaciones}"</span>
            </div>
          )}
          
          {isAdmin && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  if (window.confirm('¿Está seguro de que desea eliminar este registro? Esta acción no se puede deshacer.')) {
                    deleteDoc(doc(db, 'registros', item.raw.id))
                      .then(() => {
                        alert("Registro eliminado con éxito.");
                      })
                      .catch(err => {
                        console.error("Error al eliminar registro:", err);
                        if (err.code === 'permission-denied') {
                          alert("No tiene permisos para eliminar este registro. Verifique que sea administrador.");
                        } else {
                          alert("Error al intentar eliminar el registro.");
                        }
                        handleFirestoreError(err, OperationType.DELETE, 'registros');
                      });
                  }
                }}
                style={{
                  background: 'none',
                  border: '1px solid #fee2e2',
                  color: '#ef4444',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  fontWeight: 500
                }}
              >
                <Trash2 size={14} /> Eliminar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
