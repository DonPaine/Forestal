import React, { useState, useEffect } from 'react';
import { collection, addDoc, deleteDoc, doc, onSnapshot, query, orderBy, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Settings, Trash2, Plus, Building, MapPin, Truck, User as UserIcon } from 'lucide-react';

export default function ConfiguracionScreen() {
  const [predios, setPredios] = useState<{id: string, nombre: string}[]>([]);
  const [transportes, setTransportes] = useState<{id: string, nombre: string}[]>([]);
  const [choferes, setChoferes] = useState<{id: string, nombre: string}[]>([]);
  const [newPredio, setNewPredio] = useState('');
  const [newTransporte, setNewTransporte] = useState('');
  const [newChofer, setNewChofer] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const qPredios = query(collection(db, 'predios'), orderBy('nombre'));
    const qTransportes = query(collection(db, 'transportes'), orderBy('nombre'));
    const qChoferes = query(collection(db, 'choferes'), orderBy('nombre'));

    const unsubP = onSnapshot(qPredios, (snap) => {
      setPredios(snap.docs.map(d => ({ id: d.id, nombre: d.data().nombre })));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'predios'));

    const unsubT = onSnapshot(qTransportes, (snap) => {
      setTransportes(snap.docs.map(d => ({ id: d.id, nombre: d.data().nombre })));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'transportes'));

    const unsubC = onSnapshot(qChoferes, (snap) => {
      setChoferes(snap.docs.map(d => ({ id: d.id, nombre: d.data().nombre })));
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'choferes'));

    return () => { unsubP(); unsubT(); unsubC(); };
  }, []);

  const handleAddPredio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPredio.trim()) return;
    try {
      await addDoc(collection(db, 'predios'), { 
        nombre: newPredio.trim(),
        activo: true,
        creado_en: serverTimestamp()
      });
      setNewPredio('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'predios');
    }
  };

  const handleAddTransporte = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTransporte.trim()) return;
    try {
      await addDoc(collection(db, 'transportes'), { 
        nombre: newTransporte.trim(),
        activo: true,
        creado_en: serverTimestamp()
      });
      setNewTransporte('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'transportes');
    }
  };

  const handleAddChofer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChofer.trim()) return;
    try {
      await addDoc(collection(db, 'choferes'), { 
        nombre: newChofer.trim(),
        activo: true,
        creado_en: serverTimestamp()
      });
      setNewChofer('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'choferes');
    }
  };

  const handleDelete = async (coll: string, id: string, nombre: string) => {
    if (!window.confirm(`¿Desea eliminar "${nombre}" de la lista?\nLos registros ya guardados no se verán afectados.`)) return;
    
    try {
      await deleteDoc(doc(db, coll, id));
    } catch (err: any) {
      console.error("Error deleting:", err);
      if (err.code === 'permission-denied') {
        alert("No tiene permisos para eliminar esto. Contacte al administrador.");
      } else {
        alert("Error al intentar eliminar. Inténtelo de nuevo.");
      }
      handleFirestoreError(err, OperationType.DELETE, `${coll}/${id}`);
    }
  };

  if (loading) return <div className="screen fade-in">Cargando configuración...</div>;

  return (
    <div className="screen fade-in">
      <div className="day-hdr" style={{ marginBottom: '16px' }}>
        <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--t1)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Settings size={18} /> Configuración de Maestros
        </span>
      </div>

      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '20px' }}>
        {/* SECCIÓN PREDIOS */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <MapPin size={20} color="var(--p1)" />
            <p className="card-title" style={{ margin: 0 }}>Gestión de Predios</p>
          </div>
          
          <form onSubmit={handleAddPredio} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input 
              type="text" 
              placeholder="Nombre del predio..." 
              value={newPredio}
              onChange={(e) => setNewPredio(e.target.value)}
              className="inp"
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-p" style={{ width: 'auto', padding: '0 12px' }}>
              <Plus size={18} />
            </button>
          </form>

          <div style={{ maxHeight: '250px', overflowY: 'auto' }}>
            {predios.map((p) => (
              <div key={p.id} className="frow" style={{ padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ fontSize: '14px' }}>{p.nombre}</span>
                <button 
                  type="button"
                  onClick={() => handleDelete('predios', p.id, p.nombre)} 
                  style={{ color: '#ef4444', background: '#fee2e2', border: 'none', cursor: 'pointer', padding: '6px', borderRadius: '4px' }}
                  title="Eliminar predio"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {predios.length === 0 && <p style={{ textAlign: 'center', color: 'var(--t3)', fontSize: '12px', padding: '20px' }}>No hay predios registrados.</p>}
          </div>
        </div>

        {/* SECCIÓN TRANSPORTES */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <Truck size={20} color="var(--p1)" />
            <p className="card-title" style={{ margin: 0 }}>Empresas de Transporte</p>
          </div>
          
          <form onSubmit={handleAddTransporte} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input 
              type="text" 
              placeholder="Nombre de la empresa..." 
              value={newTransporte}
              onChange={(e) => setNewTransporte(e.target.value)}
              className="inp"
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-p" style={{ width: 'auto', padding: '0 12px' }}>
              <Plus size={18} />
            </button>
          </form>

          <div style={{ maxHeight: '250px', overflowY: 'auto' }}>
            {transportes.map((t) => (
              <div key={t.id} className="frow" style={{ padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ fontSize: '14px' }}>{t.nombre}</span>
                <button 
                  type="button"
                  onClick={() => handleDelete('transportes', t.id, t.nombre)} 
                  style={{ color: '#ef4444', background: '#fee2e2', border: 'none', cursor: 'pointer', padding: '6px', borderRadius: '4px' }}
                  title="Eliminar empresa"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {transportes.length === 0 && <p style={{ textAlign: 'center', color: 'var(--t3)', fontSize: '12px', padding: '20px' }}>No hay empresas registradas.</p>}
          </div>
        </div>
        {/* SECCIÓN CHOFERES */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <UserIcon size={20} color="var(--p1)" />
            <p className="card-title" style={{ margin: 0 }}>Choferes</p>
          </div>
          
          <form onSubmit={handleAddChofer} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input 
              type="text" 
              placeholder="Nombre del chofer..." 
              value={newChofer}
              onChange={(e) => setNewChofer(e.target.value)}
              className="inp"
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-p" style={{ width: 'auto', padding: '0 12px' }}>
              <Plus size={18} />
            </button>
          </form>

          <div style={{ maxHeight: '250px', overflowY: 'auto' }}>
            {choferes.map((c) => (
              <div key={c.id} className="frow" style={{ padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ fontSize: '14px' }}>{c.nombre}</span>
                <button 
                  type="button"
                  onClick={() => handleDelete('choferes', c.id, c.nombre)} 
                  style={{ color: '#ef4444', background: '#fee2e2', border: 'none', cursor: 'pointer', padding: '6px', borderRadius: '4px' }}
                  title="Eliminar chofer"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {choferes.length === 0 && <p style={{ textAlign: 'center', color: 'var(--t3)', fontSize: '12px', padding: '20px' }}>No hay choferes registrados.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
