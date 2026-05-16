import React, { useState, useEffect } from 'react';
import { 
  Trees, Ruler, Truck, List as ListIcon, BarChart2, Info, 
  Calendar, FileText, MapPin, Building, User as UserIcon, Box, 
  CheckCircle2, Check, Wifi, Download, FileDown, LogOut, Trash2, ChevronDown, ChevronUp, Settings
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, serverTimestamp, setDoc, doc, getDoc, getDocFromServer, query, orderBy, onSnapshot, deleteDoc, limit } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

import { FactorType } from './types';
import { fmtN, fmtDate } from './utils';
import ConversorScreen from './components/ConversorScreen';
import RegistroScreen from './components/RegistroScreen';
import ListadoScreen from './components/ListadoScreen';
import DashboardScreen from './components/DashboardScreen';
import ConfiguracionScreen from './components/ConfiguracionScreen';

// ─────────────────────────────────────────
// APP COMPONENT
// ─────────────────────────────────────────
export const DEFAULT_FACTORES: Record<string, FactorType> = {
  'pira-265':  { factor: 1.4980, label: 'Pino 2,65 m',        confirmado: true  },
  'pin-410':  { factor: 1.5231, label: 'Pino 4,10 m',        confirmado: false },
  'glob-350': { factor: 1.0,    label: 'E. globulus 3,50 m',  confirmado: false }
};

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed', platform: string }>;
  prompt(): Promise<void>;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('conversor');
  const [factores, setFactores] = useState<Record<string, FactorType>>({...DEFAULT_FACTORES, manual: { factor: null, label: 'Factor manual', confirmado: true }});
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingSync, setPendingSync] = useState(false);
  const [syncToast, setSyncToast] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let unsubFactores: (() => void) | null = null;
    let unsubRegistrosSync: (() => void) | null = null;

    const unsub = onAuthStateChanged(auth, async (u) => {
      console.log("Auth state changed:", u ? `${u.email} (Verified: ${u.emailVerified})` : "No user");
      setUser(u);
      
      if (u) {
        setLoading(true);
        // Start factors listener only after auth is confirmed
        const qFactores = query(collection(db, 'factores'));
        unsubFactores = onSnapshot(qFactores, (snap) => {
          const dbFactores: Record<string, FactorType> = {};
          snap.docs.forEach(d => {
            const data = d.data();
            dbFactores[d.id] = { factor: data.factor, label: data.especieMedida, confirmado: data.confirmado, notas: data.notas };
          });
          setFactores(prev => ({...DEFAULT_FACTORES, ...dbFactores, manual: prev.manual}));
        }, (error) => {
          handleFirestoreError(error, OperationType.LIST, 'factores');
        });

        // Global sync listener for registros
        const qSync = query(collection(db, 'registros'), orderBy('creado_en', 'desc'), limit(1));
        unsubRegistrosSync = onSnapshot(qSync, { includeMetadataChanges: true }, (snap) => {
          const hasPending = snap.metadata.hasPendingWrites;
          setPendingSync(prev => {
            if (prev === true && hasPending === false && navigator.onLine) {
              // Went from pending to synced
              setSyncToast(true);
              setTimeout(() => setSyncToast(false), 4000);
            }
            return hasPending;
          });
        });

        try {

          const userRef = doc(db, 'users', u.uid);
          const userSnap = await getDocFromServer(userRef).catch(() => getDoc(userRef));
          
          const admins = ['marcos.paine@gmail.com', 'se.paine76@gmail.com'];
          const userRole = admins.includes(u.email || '') ? 'admin' : 'operador';

          if (!userSnap.exists() && u.email) {
            await setDoc(userRef, {
              email: u.email,
              nombre: u.displayName || '',
              rol: userRole
            });
          } else if (userSnap.exists() && userSnap.data().rol !== userRole) {
            // Update role if changed in hardcoded list
            await setDoc(userRef, { rol: userRole }, { merge: true });
          }
        } catch (error: any) {
          console.error("Firestore bootstrap error:", error);
        }
      } else {
        // Cleanup listener if user logs out
        if (unsubFactores) {
          unsubFactores();
          unsubFactores = null;
        }
        if (unsubRegistrosSync) {
          unsubRegistrosSync();
          unsubRegistrosSync = null;
        }
      }
      setLoading(false);
    });

    return () => {
      unsub();
      if (unsubFactores) unsubFactores();
      if (unsubRegistrosSync) unsubRegistrosSync();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const login = async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      console.error(error);
    }
  };

  const logout = () => signOut(auth);

  const admins = ['marcos.paine@gmail.com', 'se.paine76@gmail.com'];
  const isAdmin = user ? admins.includes(user.email || '') : false;

  if (loading) return <div className="screen fade-in" style={{display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh'}}>Cargando...</div>;

  if (!user) {
    return (
      <div className="login-screen">
        <div className="card" style={{ maxWidth: '340px', textAlign: 'center' }}>
          <Trees size={48} color="var(--p1)" style={{ marginBottom: '15px' }} />
          <h1 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '8px' }}>Control Forestal</h1>
          <p style={{ color: 'var(--t2)', fontSize: '13px', marginBottom: '25px' }}>Acceda con su cuenta corporativa para registrar guías y consultar factores.</p>
          <button className="btn-p" onClick={login}>Iniciar sesión con Google</button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <header className="main-header">
        <div className="header-top">
          <div className="logo-area">
            <Trees size={24} className="logo-icon" />
            <div className="logo-text">
              <span className="logo-main">Forestal</span>
              <span className="logo-sub">Panel de Control</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {installPrompt ? (
              <button 
                onClick={handleInstallClick}
                style={{ 
                  background: 'var(--p1)', 
                  color: 'white', 
                  border: 'none', 
                  padding: '6px 12px', 
                  borderRadius: '6px', 
                  fontSize: '11px', 
                  fontWeight: 600, 
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                }}
              >
                <Download size={14} /> Instalar
              </button>
            ) : (
              <button 
                onClick={() => setShowInstallHelp(true)}
                style={{ 
                  background: 'rgba(255,255,255,0.15)', 
                  border: 'none', 
                  padding: '6px', 
                  borderRadius: '50%', 
                  cursor: 'pointer',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Cómo instalar la app"
              >
                <Info size={16} />
              </button>
            )}
            {!isOnline && (
              <span style={{ 
                background: '#fee2e2', 
                color: '#ef4444', 
                fontSize: '10px', 
                padding: '4px 8px', 
                borderRadius: '12px', 
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}>
                <Wifi size={12} /> Desconectado
              </span>
            )}
            <button className="logout-btn" onClick={logout} title="Cerrar sesión">
              <LogOut size={18} />
            </button>
          </div>
        </div>
        
        <nav className="main-nav">
          <button className={`nav-item ${activeTab === 'conversor' ? 'active' : ''}`} onClick={() => setActiveTab('conversor')}>
            <Ruler size={18} />Conversor
          </button>
          <button className={`nav-item ${activeTab === 'registro' ? 'active' : ''}`} onClick={() => setActiveTab('registro')}>
            <Truck size={18} />Carga
          </button>
          <button className={`nav-item ${activeTab === 'listado' ? 'active' : ''}`} onClick={() => setActiveTab('listado')}>
            <ListIcon size={18} />Historial
          </button>
          <button className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <BarChart2 size={18} />Resumen
          </button>
          {isAdmin && (
            <button className={`nav-item ${activeTab === 'config' ? 'active' : ''}`} onClick={() => setActiveTab('config')}>
              <Settings size={18} />Config
            </button>
          )}
        </nav>
      </header>

      <main className="main-content">
        {pendingSync && (
          <div style={{ background: '#fef3c7', color: '#d97706', padding: '8px 16px', textAlign: 'center', fontSize: '12px', fontWeight: 600 }}>
            <span style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px' }}>
               Usted está trabajando sin conexión. Sus cambios se guardan y se sincronizarán al recuperar señal.
            </span>
          </div>
        )}
        
        {activeTab === 'conversor' && <ConversorScreen factores={factores} />}
        {activeTab === 'registro' && <RegistroScreen userId={user.uid} factores={factores} isOnline={isOnline} />}
        {activeTab === 'listado' && <ListadoScreen factores={factores} isAdmin={isAdmin} />}
        {activeTab === 'dashboard' && <DashboardScreen factores={factores} isAdmin={isAdmin} />}
        {activeTab === 'config' && isAdmin && <ConfiguracionScreen />}
      </main>

      {syncToast && (
        <div style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          background: 'var(--gd)',
          color: 'white',
          padding: '12px 20px',
          borderRadius: '8px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)',
          zIndex: 1000,
          animation: 'slideUp 0.3s ease-out'
        }}>
          <CheckCircle2 size={20} /> ¡Conexión recuperada! Registros sincronizados.
        </div>
      )}

      {showInstallHelp && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.7)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }} onClick={() => setShowInstallHelp(false)}>
          <div style={{
            background: 'white',
            padding: '24px',
            borderRadius: '16px',
            maxWidth: '400px',
            width: '100%',
            position: 'relative'
          }} onClick={e => e.stopPropagation()}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Download size={22} /> Cómo instalar en Android
            </h2>
            
            <ol style={{ paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '14px', lineHeight: '1.5' }}>
              <li><strong>Opción 1 (PWA):</strong> Use el botón <span style={{ background: '#eee', padding: '2px 4px', borderRadius: '4px', fontWeight: 'bold' }}>"Open in new tab"</span>. En Chrome, toque <strong>(⋮)</strong> y elija <strong>"Instalar aplicación"</strong>.</li>
              <li><strong>Opción 2 (APK Real):</strong> Esta es la mejor para su cliente. Copie la <strong>URL de Compartir</strong> de esta app y péguela en <a href="https://www.pwabuilder.com" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--p1)', fontWeight: 'bold' }}>PWABuilder.com</a>.</li>
              <li>PWABuilder le generará un archivo <strong>.apk</strong> que su cliente podrá descargar e instalar directamente como cualquier app de Android.</li>
              <li>He configurado internamente todos los certificados y "screenshots" necesarios para que el proceso en PWABuilder sea automático y profesional.</li>
            </ol>

            <div style={{ marginTop: '20px', padding: '12px', background: '#f0fdf4', borderRadius: '8px', fontSize: '13px', color: '#166534' }}>
              <strong>Nota:</strong> Para ver esta opción debe abrir la <strong>URL de publicación</strong> directa (Share) o abrir en una pestaña nueva.
            </div>

            <button 
              className="btn-p" 
              style={{ marginTop: '20px', width: '100%' }}
              onClick={() => setShowInstallHelp(false)}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
