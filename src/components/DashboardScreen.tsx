import React, { useState, useEffect } from 'react';
import { FileDown } from 'lucide-react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { FactorType } from '../types';
import { fmtN, fmtDate } from '../utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface DashboardScreenProps {
  factores: Record<string, FactorType>;
  isAdmin: boolean;
}

export default function DashboardScreen({ factores, isAdmin }: DashboardScreenProps) {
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
      handleFirestoreError(error, OperationType.LIST, 'registros/dashboard');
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
  const totalM3 = filteredRegistros.reduce((sum, r) => sum + (r.metros_cubicos || 0), 0);
  const totalGuias = filteredRegistros.length;
  const totalValor = filteredRegistros.reduce((sum, r) => sum + (r.valor_total || 0), 0);
  const avgPrecio = totalM3 > 0 ? totalValor / totalM3 : 0;
  
  const totalPino = filteredRegistros.filter(r => r.especieMedida?.startsWith('pin')).reduce((sum, r) => sum + (r.metros_cubicos || 0), 0);
  const totalEuca = filteredRegistros.filter(r => r.especieMedida?.startsWith('euc')).reduce((sum, r) => sum + (r.metros_cubicos || 0), 0);

  // Group by clasificacion
  const clasesObj = filteredRegistros.reduce((acc, r) => {
    const cl = r.clasificacion || 'regular';
    if (!acc[cl]) acc[cl] = { m3: 0, valor: 0 };
    acc[cl].m3 += (r.metros_cubicos || 0);
    acc[cl].valor += (r.valor_total || 0);
    return acc;
  }, {} as Record<string, {m3: number, valor: number}>);
  
  const porClasificacion = Object.entries(clasesObj) as [string, {m3: number, valor: number}][];
  porClasificacion.sort((a,b) => b[1].m3 - a[1].m3);

  // Group by transporte
  const transObj = filteredRegistros.reduce((acc, r) => {
    const tr = r.empresa_transporte || 'Otra';
    if (!acc[tr]) acc[tr] = { m3: 0 };
    acc[tr].m3 += (r.metros_cubicos || 0);
    return acc;
  }, {} as Record<string, {m3: number}>);

  const porTransporte = Object.entries(transObj) as [string, {m3: number}][];
  porTransporte.sort((a,b) => b[1].m3 - a[1].m3);

  // Group by predio
  const predioObj = filteredRegistros.reduce((acc, r) => {
    const pr = r.predio || 'Faena Automática';
    if (!acc[pr]) acc[pr] = { m3: 0, valor: 0 };
    acc[pr].m3 += (r.metros_cubicos || 0);
    acc[pr].valor += (r.valor_total || 0);
    return acc;
  }, {} as Record<string, {m3: number, valor: number}>);

  const porPredio = Object.entries(predioObj) as [string, {m3: number, valor: number}][];
  porPredio.sort((a,b) => b[1].m3 - a[1].m3);

  const todayStr = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

  const exportCSV = () => {
    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      return `"${String(val).replace(/"/g, '""')}"`;
    };

    const lines: string[] = [];

    // Título y Fecha
    const rangeLabel = range === 'custom' ? `DESDE ${customStart || '?'} HASTA ${customEnd || '?'}` : range.toUpperCase();
    lines.push(escapeCsv(`INFORME RESUMEN FORESTAL (${rangeLabel})`));
    lines.push(escapeCsv(`Fecha de generación: ${new Date().toLocaleString('es-CL')}`));
    lines.push('');

    // RESUMEN GENERAL
    lines.push(escapeCsv('RESUMEN GENERAL'));
    const headers = ['Métrica', 'Valor'];
    lines.push(headers.map(escapeCsv).join(';'));
    lines.push([escapeCsv('Metros Cúbicos Totales'), escapeCsv(fmtN(totalM3.toFixed(2)))].join(';'));
    lines.push([escapeCsv('Cargas Registradas'), escapeCsv(totalGuias)].join(';'));
    if (isAdmin) {
      lines.push([escapeCsv('Valor Total'), escapeCsv(`$${Math.round(totalValor).toLocaleString('es-CL')}`)].join(';'));
      lines.push([escapeCsv('Precio Promedio m³'), escapeCsv(`$${Math.round(avgPrecio).toLocaleString('es-CL')}`)].join(';'));
    }
    lines.push('');

    // POR CLASIFICACIÓN
    lines.push(escapeCsv('DESGLOSE POR CLASIFICACIÓN'));
    const clHeaders = ['Clasificación', 'Volumen (m³)'];
    if (isAdmin) clHeaders.push('Valor Total');
    lines.push(clHeaders.map(escapeCsv).join(';'));
    porClasificacion.forEach(([cl, data]) => {
      const row = [escapeCsv(cl), escapeCsv(fmtN(data.m3.toFixed(2)))];
      if (isAdmin) row.push(escapeCsv(`$${Math.round(data.valor).toLocaleString('es-CL')}`));
      lines.push(row.join(';'));
    });
    lines.push('');

    // POR TRANSPORTE
    lines.push(escapeCsv('DESGLOSE POR EMPRESA DE TRANSPORTE'));
    lines.push([escapeCsv('Transporte'), escapeCsv('Volumen (m³)')].join(';'));
    porTransporte.forEach(([tr, data]) => {
      lines.push([escapeCsv(tr), escapeCsv(fmtN(data.m3.toFixed(2)))].join(';'));
    });
    lines.push('');

    // POR PREDIO
    lines.push(escapeCsv('DESGLOSE POR PREDIO'));
    const prHeaders = ['Predio', 'Volumen (m³)'];
    if (isAdmin) prHeaders.push('Valor Total');
    lines.push(prHeaders.map(escapeCsv).join(';'));
    porPredio.forEach(([pr, data]) => {
      const row = [escapeCsv(pr), escapeCsv(fmtN(data.m3.toFixed(2)))];
      if (isAdmin) row.push(escapeCsv(`$${Math.round(data.valor).toLocaleString('es-CL')}`));
      lines.push(row.join(';'));
    });

    const csvContent = "\uFEFF" + lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `informe_resumen_${range}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportPDF = (view: boolean = false) => {
    const doc = new jsPDF();
    
    // Título Central
    doc.setFontSize(20);
    doc.setTextColor(46, 125, 50); // Verde corporativo
    const rangeLabel = range === 'custom' ? `${customStart || '?'} al ${customEnd || '?'}` : range.toUpperCase();
    doc.text(`Informe de Operación (${rangeLabel})`, 105, 20, { align: "center" });
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Generado el: ${new Date().toLocaleString('es-CL')}`, 105, 28, { align: "center" });

    // 1. RESUMEN EJECUTIVO
    doc.setFontSize(14);
    doc.setTextColor(0);
    doc.text("1. Resumen Ejecutivo", 14, 40);

    const periodLabel = range === 'day' ? 'Hoy' : range === 'week' ? 'Semanal' : range === 'month' ? 'Mensual' : range === 'all' ? 'Histórico' : 'Personalizado';
    const resumenData = [
      ["Periodo", periodLabel],
      ...(range === 'custom' ? [["Intervalo", `${customStart || '—'} a ${customEnd || '—'}`]] : []),
      ["Volumen Total", `${fmtN(totalM3.toFixed(2))} m³`],
      ["Cantidad de Guías", totalGuias.toString()],
    ];

    if (isAdmin) {
      resumenData.push(["Valor Total Facturado (aprox)", `$${Math.round(totalValor).toLocaleString('es-CL')}`]);
      resumenData.push(["Precio Promedio por m³", `$${Math.round(avgPrecio).toLocaleString('es-CL')}`]);
    }

    resumenData.push(["Total Pino", `${fmtN(totalPino.toFixed(2))} m³`]);
    resumenData.push(["Total Eucaliptus", `${fmtN(totalEuca.toFixed(2))} m³`]);

    autoTable(doc, {
      body: resumenData,
      startY: 45,
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 3 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 } }
    });

    let lastY = (doc as any).lastAutoTable.finalY + 15;

    // 2. DETALLE POR CATEGORÍA
    doc.text("2. Desglose por Clasificación", 14, lastY);
    const clHead = ['Clasificación', 'Volumen (m³)'];
    if (isAdmin) clHead.push('Valor Total');

    autoTable(doc, {
      head: [clHead],
      body: porClasificacion.map(([cl, data]) => {
        const row = [cl.toUpperCase(), fmtN(data.m3.toFixed(2))];
        if (isAdmin) row.push(`$${Math.round(data.valor).toLocaleString('es-CL')}`);
        return row;
      }),
      startY: lastY + 5,
      theme: 'striped',
      headStyles: { fillColor: [46, 125, 50] }
    });

    lastY = (doc as any).lastAutoTable.finalY + 15;

    // 3. DETALLE POR PREDIO
    doc.text("3. Desglose por Predio", 14, lastY);
    const prHead = ['Predio', 'Volumen (m³)'];
    if (isAdmin) prHead.push('Valor Total');

    autoTable(doc, {
      head: [prHead],
      body: porPredio.map(([pr, data]) => {
        const row = [pr, fmtN(data.m3.toFixed(2))];
        if (isAdmin) row.push(`$${Math.round(data.valor).toLocaleString('es-CL')}`);
        return row;
      }),
      startY: lastY + 5,
      theme: 'striped',
      headStyles: { fillColor: [70, 70, 70] }
    });

    lastY = (doc as any).lastAutoTable.finalY + 15;

    // 4. TRANSPORTE
    doc.text("4. Volumen por Empresa de Transporte", 14, lastY);
    autoTable(doc, {
      head: [['Empresa', 'Volumen (m³)', '% Participación']],
      body: porTransporte.map(([tr, data]) => [
        tr, 
        fmtN(data.m3.toFixed(2)),
        `${((data.m3 / (totalM3 || 1)) * 100).toFixed(1)}%`
      ]),
      startY: lastY + 5,
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138] }
    });

    if (view) {
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      const newWindow = window.open(url, '_blank');
      if (!newWindow) {
        alert("Por favor, permita las ventanas emergentes para visualizar el PDF.");
      }
    } else {
      doc.save(`resumen_operativo_${range}_${new Date().toISOString().split('T')[0]}.pdf`);
    }
  };

  return (
    <div className="screen fade-in">
      <div className="day-hdr" style={{ marginBottom: '8px' }}>
        <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--t1)' }}>
          {range === 'day' ? `Resumen Hoy (${todayStr})` : range === 'week' ? 'Resumen Semanal' : range === 'month' ? 'Resumen Mensual' : range === 'all' ? 'Resumen Histórico' : 'Resumen Personalizado'}
        </span>
        <span className="badge b-blue">{isAdmin ? 'Administrador' : 'Operador'}</span>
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
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', background: 'var(--bg)', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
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

      <div className="stat-grid" style={{ gridTemplateColumns: isAdmin ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)' }}>
        <div className="stat"><p>m³ totales</p><span>{fmtN(totalM3.toFixed(1))} <small>m³</small></span></div>
        <div className="stat"><p>Pino</p><span>{fmtN(totalPino.toFixed(1))} <small>m³</small></span></div>
        <div className="stat"><p>Eucalipto</p><span>{fmtN(totalEuca.toFixed(1))} <small>m³</small></span></div>
        <div className="stat"><p>Cargas registradas</p><span>{totalGuias} <small>guías</small></span></div>
        {isAdmin && (
          <>
            <div className="stat"><p>Valor total</p><span style={{ fontSize: '14px' }}>${Math.round(totalValor).toLocaleString('es-CL')}</span></div>
            <div className="stat"><p>Precio prom. m³</p><span>${Math.round(avgPrecio).toLocaleString('es-CL')}</span></div>
          </>
        )}
      </div>

      {porClasificacion.length > 0 && (
        <div className="card">
          <p className="card-title">Por clasificación</p>
          {porClasificacion.map(([cl, data], i) => (
             <FRow 
                key={cl}
                label={<span className={`cl ${cl === 'podado' ? 'cl-pod' : cl === 'pulpable' ? 'cl-pul' : cl === 'aserrable' ? 'cl-ase' : 'cl-reg'}`} style={{textTransform: 'capitalize'}}>{cl}</span>} 
                value={isAdmin ? `${fmtN(data.m3.toFixed(1))} m³ · $${Math.round(data.valor).toLocaleString('es-CL')}` : `${fmtN(data.m3.toFixed(1))} m³`} 
                isLast={i === porClasificacion.length - 1} 
             />
          ))}
        </div>
      )}

      {porTransporte.length > 0 && (
        <div className="card">
          <p className="card-title">Por empresa transporte</p>
          {porTransporte.map(([tr, data], i) => (
             <FRow 
                key={tr}
                label={tr} 
                value={`${fmtN(data.m3.toFixed(1))} m³`} 
                isLast={i === porTransporte.length - 1} 
             />
          ))}
        </div>
      )}

      {porPredio.length > 0 && (
        <div className="card">
          <p className="card-title">Por predio</p>
          {porPredio.map(([pr, data], i) => (
            <FRow 
              key={pr}
              label={pr} 
              value={isAdmin ? `${fmtN(data.m3.toFixed(1))} m³ · $${Math.round(data.valor).toLocaleString('es-CL')}` : `${fmtN(data.m3.toFixed(1))} m³`} 
              isLast={i === porPredio.length - 1} 
            />
          ))}
        </div>
      )}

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

const FRow: React.FC<{ label: React.ReactNode, value: string, isLast?: boolean }> = ({ label, value, isLast = false }) => {
  return (
    <div className="frow" style={isLast ? { borderBottom: 'none' } : {}}>
      <span style={{ fontSize: '13px' }}>{label}</span>
      <span style={{ fontFamily: 'var(--fm)', fontSize: '13px' }}>{value}</span>
    </div>
  );
}
