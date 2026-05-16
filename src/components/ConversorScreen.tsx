import React, { useState } from 'react';
import { Info, Trash2 } from 'lucide-react';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { FactorType } from '../types';
import { fmtN } from '../utils';

// We need DEFAULT_FACTORES to check if a factor is default
import { DEFAULT_FACTORES } from '../App';

export default function ConversorScreen({ factores }: { factores: Record<string, FactorType> }) {
  const [medida, setMedida] = useState('pira-265');
  const [mr, setMr] = useState(20);
  const [modoManual, setModoManual] = useState(false);
  const [factorManual, setFactorManual] = useState<number | ''>('');
  
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newFactor, setNewFactor] = useState('');

  const FACTORES = factores;

  const info = FACTORES[medida as keyof typeof FACTORES];
  
  let factorAplicado: number | null = null;
  let labelFactor = '';

  if (modoManual || medida === 'manual') {
    factorAplicado = typeof factorManual === 'number' ? factorManual : null;
    labelFactor = factorAplicado ? 'factor manual' : '';
  } else {
    factorAplicado = info?.factor || null;
    labelFactor = info?.label || '';
  }

  const handleMedidaChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setMedida(e.target.value);
    if (e.target.value === 'manual') {
      setModoManual(true);
    } else {
      setModoManual(false);
    }
  };

  const calcM3 = (factorAplicado && mr) ? (mr * factorAplicado) : 0;

  return (
    <div className="screen fade-in">
      <div className="card">
        <p className="card-title">Conversor de medidas</p>
        
        <div className="fw">
          <label className="fl">Especie y medida de corte</label>
          <select value={medida} onChange={handleMedidaChange}>
            {Object.entries(FACTORES).map(([key, f]) => (
              <option key={key} value={key}>
                {f.label} {f.confirmado ? '' : (key === 'manual' || !f.factor ? '⚠ pendiente' : '⚠ prov.')}
              </option>
            ))}
          </select>
        </div>

        <div className="fw">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
            <label className="fl" style={{ margin: 0 }}>Factor de conversión</label>
            {medida !== 'manual' && (
              <button 
                onClick={() => setModoManual(!modoManual)}
                style={{ fontSize: '11px', color: 'var(--gm)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
              >
                {modoManual ? '← Usar factor guardado' : 'Ingresar manualmente'}
              </button>
            )}
          </div>
          
          {!modoManual ? (
            <div style={{ padding: '10px 11px', border: '0.5px solid var(--br)', borderRadius: 'var(--rm)', background: 'var(--sb)', fontFamily: 'var(--fm)', fontSize: '14px', color: 'var(--t2)' }}>
              <span>{info?.factor ? fmtN(info.factor.toFixed(4)) : 'Sin factor'}</span>
              <span style={{ fontSize: '11px', color: info?.confirmado ? 'var(--t3)' : 'var(--rt)', marginLeft: '6px' }}>
                {info?.confirmado ? '· confirmado' : info?.factor ? '· provisional ⚠' : '· pendiente de configurar'}
              </span>
            </div>
          ) : (
            <>
              <input 
                type="number" 
                step="0.0001" 
                placeholder="Ej: 1,4980" 
                value={factorManual}
                onChange={(e) => setFactorManual(e.target.value ? parseFloat(e.target.value) : '')}
                style={{ marginTop: '6px' }}
                autoFocus
              />
              <span style={{ fontSize: '11px', color: 'var(--gs)', marginTop: '4px', display: 'block' }}>
                Este factor se usará solo para este cálculo, no modifica los datos guardados.
              </span>
            </>
          )}
        </div>

        <div className="fw">
          <label className="fl">Metros ruma (mr)</label>
          <input 
            type="number" 
            value={mr} 
            onChange={(e) => setMr(parseFloat(e.target.value) || 0)} 
          />
        </div>

        <div className="result-box">
          <p className="result-label">Resultado en metros cúbicos (m³)</p>
          <p className="result-value">
            {(!factorAplicado || mr === 0) ? (mr === 0 ? '0,000 m³' : '—') : `${fmtN(calcM3.toFixed(3))} m³`}
          </p>
          <p className="result-sub">
            {!factorAplicado 
              ? 'Ingrese un factor para calcular' 
              : `${fmtN(mr)} mr × ${fmtN(factorAplicado.toFixed(4))} (${labelFactor})`}
          </p>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p className="card-title" style={{ margin: 0 }}>Factores configurados</p>
          <button className="btn-s" style={{ width: 'auto', padding: '4px 10px' }} onClick={() => setShowAddForm(!showAddForm)}>
            {showAddForm ? 'Cancelar' : '+ Agregar especie'}
          </button>
        </div>

        {showAddForm && (
          <form style={{ marginTop: '16px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }} onSubmit={async (e) => {
            e.preventDefault();
            if (!newLabel || !newFactor) return;
            const factorVal = parseFloat(newFactor.replace(',', '.'));
            if (isNaN(factorVal) || factorVal <= 0) return alert('Factor inválido');
            const id = newLabel.toLowerCase().replace(/[^a-z0-9]/g, '-') + '-' + Date.now().toString().slice(-4);
            try {
              await setDoc(doc(db, 'factores', id), {
                especieMedida: newLabel,
                factor: factorVal,
                confirmado: true
              });
              setMedida(id);
              setShowAddForm(false);
              setNewLabel('');
              setNewFactor('');
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, 'factores');
              alert('Error al guardar.');
            }
          }}>
            <div className="fw">
              <label className="fl">Nombre Especie y Medida (ej: Eucalipto 2,44)</label>
              <input type="text" placeholder="Nombre descriptivo" value={newLabel} onChange={e => setNewLabel(e.target.value)} required />
            </div>
            <div className="fw">
              <label className="fl">Factor volumétrico (ej: 1.55)</label>
              <input type="number" step="0.0001" placeholder="Ej: 1.4980" value={newFactor} onChange={e => setNewFactor(e.target.value)} required />
            </div>
            <button type="submit" className="btn-p">Guardar factor en el sistema</button>
          </form>
        )}

        {Object.entries(FACTORES).filter(([k]) => k !== 'manual').map(([k, f]) => {
          const isDefault = Object.keys(DEFAULT_FACTORES).includes(k);
          return (
          <div className="frow" key={k}>
            <span><span className="sp" style={{ background: '#e2e8f0', color: '#475569', padding: '2px 6px', borderRadius: '4px' }}>{f.label}</span></span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {f.factor ? (
                 <span className={f.confirmado ? 'fval' : 'factor-tag'}>
                   {f.confirmado ? fmtN(f.factor.toFixed(4)) : `≈ ${fmtN(f.factor.toFixed(4))}`}
                 </span>
              ) : (
                 <span className="factor-pend">Por configurar</span>
              )}
              {!isDefault && (
                <button 
                  onClick={async () => {
                    if (window.confirm(`¿Seguro que deseas eliminar el factor para ${f.label}?`)) {
                      try {
                        await deleteDoc(doc(db, 'factores', k));
                        if (medida === k) setMedida('pira-265');
                      } catch (e) {
                        handleFirestoreError(e, OperationType.DELETE, 'factores');
                      }
                    }
                  }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--rt)', padding: '2px', display: 'flex', alignItems: 'center' }}
                  title="Eliminar factor"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>
        )})}

        <div className="alert alert-warn" style={{ marginTop: '12px', marginBottom: 0 }}>
          <Info size={16} className="shrink-0" />
          Los factores añadidos se sincronizan con la base de datos de forestal.
        </div>
      </div>
    </div>
  );
}
