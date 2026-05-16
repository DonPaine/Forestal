import React, { useState, useEffect } from 'react';
import { 
  Wifi, FileText, Calendar, MapPin, Info, Ruler, Box, 
  Building, User as UserIcon, CheckCircle2, Check, Clock
} from 'lucide-react';
import { doc, getDoc, setDoc, serverTimestamp, collection, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { FactorType } from '../types';
import { fmtN } from '../utils';
import { AnimatePresence, motion } from 'motion/react';

interface RegistroScreenProps {
  userId: string;
  factores: Record<string, FactorType>;
  isOnline: boolean;
}

export default function RegistroScreen({ userId, factores, isOnline }: RegistroScreenProps) {
  const [modo, setModo] = useState<'mr' | 'm3'>('mr');
  const [guia, setGuia] = useState('');
  const [fecha, setFecha] = useState(new Date().toISOString().split('T')[0]);
  const [predio, setPredio] = useState('');
  const [faenaId] = useState('faena_mock_1');
  const [medida, setMedida] = useState('pira-265');
  const [clasificacion, setClasificacion] = useState('regular');
  const [mr, setMr] = useState(0);
  const [m3Dir, setM3Dir] = useState<number | ''>('');
  const [empresaTransporte, setEmpresaTransporte] = useState('');
  const [conductor, setConductor] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [precio, setPrecio] = useState(11200);
  
  const [prediosList, setPrediosList] = useState<{id: string, nombre: string}[]>([]);
  const [transportesList, setTransportesList] = useState<{id: string, nombre: string}[]>([]);
  const [choferesList, setChoferesList] = useState<{id: string, nombre: string}[]>([]);
  
  const [showToast, setShowToast] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<{guia: string, m3: number} | null>(null);
  const [recentRegistros, setRecentRegistros] = useState<any[]>([]);

  useEffect(() => {
    const qP = query(collection(db, 'predios'), orderBy('nombre'));
    const qT = query(collection(db, 'transportes'), orderBy('nombre'));
    const qC = query(collection(db, 'choferes'), orderBy('nombre'));
    const qR = query(collection(db, 'registros'), orderBy('creado_en', 'desc'), limit(5));

    const unsubP = onSnapshot(qP, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, nombre: d.data().nombre }));
      setPrediosList(data);
      if (data.length > 0 && !predio) setPredio(data[0].nombre);
    });

    const unsubT = onSnapshot(qT, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, nombre: d.data().nombre }));
      setTransportesList(data);
      if (data.length > 0 && !empresaTransporte) setEmpresaTransporte(data[0].nombre);
    });

    const unsubC = onSnapshot(qC, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, nombre: d.data().nombre }));
      setChoferesList(data);
      if (data.length > 0 && !conductor) setConductor(data[0].nombre);
    });

    const unsubR = onSnapshot(qR, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setRecentRegistros(data);
    });

    return () => { unsubP(); unsubT(); unsubC(); unsubR(); };
  }, [predio, empresaTransporte, conductor]);

  const FACTORES = factores;
  const info = FACTORES[medida as keyof typeof FACTORES];
  
  let m3val = 0;
  let detalle = '';

  if (modo === 'mr') {
    if (info && info.factor) {
      m3val = mr * info.factor;
      detalle = `${fmtN(mr)} mr × ${fmtN(info.factor.toFixed(4))}${!info.confirmado ? ' ⚠ factor provisional' : ''}`;
    } else {
      detalle = 'Factor no configurado para esta medida';
    }
  } else {
    m3val = typeof m3Dir === 'number' ? m3Dir : 0;
    detalle = 'Valor tomado directamente de la guía';
  }

  const valorTotal = m3val * precio;

  const handleGuardar = async () => {
    if (!guia) return alert("Ingrese el número de guía.");
    if (!empresaTransporte) return alert("Ingrese la empresa de transporte.");
    if (!conductor) return alert("Ingrese el nombre del conductor.");
    if (m3val <= 0) return alert("El volumen (m³) debe ser mayor a 0.");

    setSaving(true);

    try {
      const registroId = crypto.randomUUID();
      const ref = doc(db, 'registros', registroId);
      
      const payload: any = {
        uuid: registroId,
        numero_guia: guia,
        fecha: fecha,
        faenaId: faenaId,
        predio: predio || 'Sin especificar',
        especieMedida: medida,
        clasificacion: clasificacion,
        modo_medicion: modo === 'm3' ? 'm3_directo' : 'mr',
        metros_cubicos: parseFloat(m3val.toFixed(3)),
        empresa_transporte: empresaTransporte,
        conductor: conductor,
        precio_m3: precio,
        valor_total: valorTotal,
        registrado_por: userId,
        creado_en: serverTimestamp()
      };

      if (modo === 'mr') {
        payload.metros_ruma = mr;
        if (info?.factor) {
          payload.factor_usado = info.factor;
        }
      }

      if (observaciones) {
        payload.observaciones = observaciones;
      }

      console.log("PAYLOAD A GUARDAR:", payload);
      
      const savePromise = setDoc(ref, payload);
      if (isOnline) {
        await savePromise;
      } else {
        // En modo offline, no hacemos await para que la UI no se quede bloqueada en "Guardando..."
        savePromise.catch(err => {
          console.warn("Error en background al guardar registro (offline queue):", err);
        });
      }

      setLastSaved({ guia, m3: payload.metros_cubicos });
      setShowToast(true);
      setTimeout(() => {
        setShowToast(false);
      }, 3500);
      
      // Reset form
      setGuia('');
      setMr(0);
      setM3Dir('');
      setObservaciones('');
    } catch (error) {
      console.warn("Error saving registro", error);
      handleFirestoreError(error, OperationType.CREATE, 'registros');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="screen fade-in">
      {isOnline ? (
        <div className="alert alert-ok" style={{background: 'var(--gl)', color: 'var(--gt)', borderColor: 'var(--gb)'}}>
          <Wifi size={16} className="shrink-0" />
          Sincronización activa (conectado a la nube)
        </div>
      ) : (
        <div className="alert alert-info" style={{background: '#fef2f2', color: '#b91c1c', borderColor: '#fecaca'}}>
          <Wifi size={16} className="shrink-0" />
          Modo offline: Los datos se guardarán localmente y se subirán al recuperar señal.
        </div>
      )}

      <div className="card">
        <p className="card-title">Nuevo registro de carga</p>

        <div className="two">
          <div className="fw">
            <label className="fl"><FileText size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }}/>N° Guía</label>
            <input type="number" placeholder="Ej: 3037" value={guia} onChange={e => setGuia(e.target.value)} />
          </div>
          <div className="fw">
            <label className="fl"><Calendar size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }}/>Fecha</label>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
          </div>
        </div>

        <div className="fw">
          <label className="fl"><MapPin size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }}/>Predio</label>
          <select value={predio} onChange={e => setPredio(e.target.value)}>
            <option value="" disabled>Seleccione un predio...</option>
            {prediosList.map(p => <option key={p.id} value={p.nombre}>{p.nombre}</option>)}
          </select>
          {prediosList.length === 0 && (
            <span style={{ fontSize: '11px', color: '#ef4444', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Info size={11} /> No hay predios configurados. Vaya a Configuración.
            </span>
          )}
        </div>

        <div className="sec-sep">Madera</div>

        <div className="fw">
          <label className="fl">Especie y medida</label>
          <select value={medida} onChange={(e) => setMedida(e.target.value)}>
            {Object.entries(FACTORES).filter(([key]) => key !== 'manual').map(([key, f]) => (
              <option key={key} value={key} disabled={!f.factor}>
                {f.label} {f.confirmado ? '' : (!f.factor ? '(factor pendiente)' : '⚠ prov.')}
              </option>
            ))}
          </select>
        </div>

        <div className="fw">
          <label className="fl">Clasificación</label>
          <select value={clasificacion} onChange={e => setClasificacion(e.target.value)}>
            <option value="regular">Regular</option>
            <option value="podado">Podado</option>
            <option value="pulpable">Pulpable</option>
            <option value="aserrable">Aserrable</option>
          </select>
        </div>

        <div className="sec-sep">¿Cómo viene medida la carga?</div>

        <div className="mode-btns">
          <button className={`mode-btn ${modo === 'mr' ? 'selected' : ''}`} onClick={() => setModo('mr')}>
            <Ruler size={22} />
            <span className="mb-label">En metro ruma</span>
            <span className="mb-sub">Calcula m³ solo</span>
          </button>
          <button className={`mode-btn ${modo === 'm3' ? 'selected' : ''}`} onClick={() => setModo('m3')}>
            <Box size={22} />
            <span className="mb-label">En m³ directo</span>
            <span className="mb-sub">Ya viene convertido</span>
          </button>
        </div>

        {modo === 'mr' ? (
          <div className="fw">
            <label className="fl">Metros ruma (mr)</label>
            <input type="number" value={mr} step="0.001" onChange={(e) => setMr(parseFloat(e.target.value) || 0)} />
          </div>
        ) : (
          <div className="fw">
            <label className="fl">Metros cúbicos (m³) — valor de la guía</label>
            <input type="number" step="0.001" placeholder="Ej: 26,619" value={m3Dir} onChange={(e) => setM3Dir(parseFloat(e.target.value) || '')} />
          </div>
        )}

        <div className="result-box" style={{ marginBottom: '13px' }}>
          <p className="result-label">{modo === 'mr' ? 'm³ calculados automáticamente' : 'm³ registrados (ingresados directamente)'}</p>
          <p className="result-value">{(info && info.factor) || modo === 'm3' ? `${fmtN(m3val.toFixed(3))} m³` : '—'}</p>
          <p className="result-sub">{detalle}</p>
          
          <div className="result-price">
            <span>Precio por m³</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <span style={{ color: 'var(--gs)', fontSize: '13px' }}>$</span>
              <input 
                type="number" 
                value={precio} 
                step="100"
                onChange={(e) => setPrecio(parseFloat(e.target.value) || 0)}
                style={{ width: '90px', padding: '4px 7px', fontSize: '13px', border: '0.5px solid var(--gb)', borderRadius: '5px', background: 'transparent', color: 'var(--gt)', fontFamily: 'var(--fm)' }}
              />
              <strong>{valorTotal > 0 ? `$${Math.round(valorTotal).toLocaleString('es-CL')}` : '—'}</strong>
            </div>
          </div>
        </div>

        <div className="sec-sep">Transporte</div>

        <div className="fw">
          <label className="fl"><Building size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }}/>Empresa de transporte</label>
          <select value={empresaTransporte} onChange={e => setEmpresaTransporte(e.target.value)}>
            <option value="" disabled>Seleccione una empresa...</option>
            {transportesList.map(t => <option key={t.id} value={t.nombre}>{t.nombre}</option>)}
          </select>
          {transportesList.length === 0 && (
            <span style={{ fontSize: '11px', color: '#ef4444', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Info size={11} /> No hay empresas de transporte configuradas.
            </span>
          )}
        </div>

        <div className="fw">
          <label className="fl"><UserIcon size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }}/>Conductor</label>
          <select value={conductor} onChange={e => setConductor(e.target.value)}>
            <option value="" disabled>Seleccione un chofer...</option>
            {choferesList.map(c => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
          </select>
          {choferesList.length === 0 && (
            <span style={{ fontSize: '11px', color: '#ef4444', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Info size={11} /> No hay choferes configurados.
            </span>
          )}
        </div>

        <div className="fw">
          <label className="fl">Observaciones (opcional)</label>
          <input type="text" placeholder="Ej: carga incompleta por lluvia" value={observaciones} onChange={e => setObservaciones(e.target.value)} />
        </div>

        <button className="btn-p" onClick={handleGuardar} disabled={saving}>
          <CheckCircle2 size={18} /> {saving ? 'Guardando...' : 'Guardar registro'}
        </button>

        {showToast && lastSaved && (
          <div className="toast show" style={{
            background: isOnline ? 'var(--gd)' : '#334155', 
            color: 'white',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '16px',
            gap: '8px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px', fontWeight: 'bold' }}>
              <CheckCircle2 size={24} /> 
              {isOnline ? '¡Registro Exitoso!' : 'Guardado Localmente'}
            </div>
            <div style={{ fontSize: '14px', opacity: 0.9 }}>
              Guía: #{lastSaved.guia} • Volumen: {lastSaved.m3} m³
            </div>
          </div>
        )}

        {recentRegistros.length > 0 && (
          <div style={{ marginTop: '30px', padding: '16px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px', fontSize: '13px', fontWeight: 600, color: 'var(--t2)' }}>
              <Clock size={16} /> Registros recientes en tiempo real
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <AnimatePresence>
                {recentRegistros.map((r) => (
                  <motion.div
                    key={r.id}
                    initial={{ opacity: 0, y: -10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ type: "spring", stiffness: 400, damping: 25 }}
                    style={{
                      background: 'white',
                      padding: '10px 12px',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--t1)' }}>Guía #{r.numero_guia}</div>
                      <div style={{ fontSize: '11px', color: 'var(--t2)' }}>{r.empresa_transporte} • {r.conductor}</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--p1)' }}>{r.metros_cubicos} m³</div>
                      <div style={{ fontSize: '11px', color: 'var(--t3)' }}>{r.modo_medicion === 'mr' ? 'desde MR' : 'Directo'}</div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
