import React, { useState, useEffect, useRef } from 'react';
import './App.css';

// URL de la Aplicación Web de Google Apps Script.
// Reemplazá con tu URL real cuando la implementes en Google Drive.
const GOOGLE_SCRIPT_URL = "URL_DE_TU_APPS_SCRIPT_AQUI";

// Determinar si estamos en el entorno nativo de Tauri
const isTauri = window.__TAURI__ !== undefined;

// Función para obtener o crear un UUID de hardware en navegador (testing)
const getOrCreateLocalDeviceUUID = () => {
  let id = localStorage.getItem('sws_dev_device_id');
  if (!id) {
    id = 'DEV-UUID-' + Math.random().toString(36).substr(2, 9).toUpperCase() + '-' + Math.random().toString(36).substr(2, 9).toUpperCase();
    localStorage.setItem('sws_dev_device_id', id);
  }
  return id;
};

function App() {
  const [inputText, setInputText] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [leadsCount, setLeadsCount] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [searchLimit, setSearchLimit] = useState(15);
  const [logs, setLogs] = useState([
    { time: new Date().toLocaleTimeString(), text: "Scrap Web System listo. Ingresá palabras clave y hacé clic en 'Iniciar Escaneo'." }
  ]);
  
  const [currentKeywordIndex, setCurrentKeywordIndex] = useState(0);
  const [totalKeywords, setTotalKeywords] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [showExcelAlert, setShowExcelAlert] = useState(false);
  const [discoveredLeads, setDiscoveredLeads] = useState([]);
  const [copiedIndex, setCopiedIndex] = useState(null);

  // Estados del licenciamiento SWS
  const [licenseKey, setLicenseKey] = useState(localStorage.getItem('sws_license_key') || "");
  const [isActivated, setIsActivated] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [licensingError, setLicensingError] = useState("");
  const [isLicensingLoading, setIsLicensingLoading] = useState(true);

  // 1. Obtener DeviceID y Validar Licencia guardada al montar
  useEffect(() => {
    const fetchDeviceIdAndValidate = async () => {
      setIsLicensingLoading(true);
      setLicensingError("");
      
      let currentDeviceId = "";
      
      if (window.electronAPI && typeof window.electronAPI.getDeviceUuid === 'function') {
        try {
          // Electron IPC para traer el UUID de hardware
          currentDeviceId = await window.electronAPI.getDeviceUuid();
        } catch (err) {
          console.error("Error al invocar getDeviceUuid en Electron:", err);
          currentDeviceId = getOrCreateLocalDeviceUUID();
        }
      } else if (isTauri) {
        try {
          // Tauri invoke para traer el UUID de hardware (se definirá en Rust)
          currentDeviceId = await window.__TAURI__.invoke('get_device_uuid');
        } catch (err) {
          console.error("Error al invocar get_device_uuid en Tauri:", err);
          currentDeviceId = getOrCreateLocalDeviceUUID();
        }
      } else {
        currentDeviceId = getOrCreateLocalDeviceUUID();
      }
      
      setDeviceId(currentDeviceId);
      
      const savedKey = localStorage.getItem('sws_license_key');
      if (savedKey) {
        await checkLicense(savedKey, currentDeviceId);
      } else {
        setIsLicensingLoading(false);
      }
    };
    
    fetchDeviceIdAndValidate();
  }, []);

  // 2. Comprobar validez de la clave de licencia
  const checkLicense = async (key, devId) => {
    if (GOOGLE_SCRIPT_URL === "URL_DE_TU_APPS_SCRIPT_AQUI" || !GOOGLE_SCRIPT_URL) {
      console.warn("[SWS LICENSING] Bypass de desarrollo activo. URL de Apps Script no configurada.");
      setIsActivated(true);
      setIsLicensingLoading(false);
      return;
    }
    
    try {
      setIsLicensingLoading(true);
      const url = `${GOOGLE_SCRIPT_URL}?action=check&key=${encodeURIComponent(key)}&deviceId=${encodeURIComponent(devId)}`;
      const res = await fetch(url);
      const data = await res.json();
      
      if (data.success) {
        setIsActivated(true);
        localStorage.setItem('sws_license_key', key);
      } else {
        setIsActivated(false);
        setLicensingError(data.message || "Licencia inválida para este dispositivo.");
        localStorage.removeItem('sws_license_key');
      }
    } catch (err) {
      console.error("Error al validar licencia:", err);
      setLicensingError("No se pudo conectar con el servidor de licencias. Verificá tu conexión a internet.");
      setIsActivated(false);
    } finally {
      setIsLicensingLoading(false);
    }
  };

  // 3. Activar una nueva clave de licencia
  const handleActivate = async (e) => {
    if (e) e.preventDefault();
    if (!licenseKey.trim()) {
      setLicensingError("Por favor, ingresá una clave de licencia.");
      return;
    }
    
    if (GOOGLE_SCRIPT_URL === "URL_DE_TU_APPS_SCRIPT_AQUI" || !GOOGLE_SCRIPT_URL) {
      setIsActivated(true);
      localStorage.setItem('sws_license_key', licenseKey);
      return;
    }
    
    try {
      setIsLicensingLoading(true);
      setLicensingError("");
      const url = `${GOOGLE_SCRIPT_URL}?action=activate&key=${encodeURIComponent(licenseKey)}&deviceId=${encodeURIComponent(deviceId)}`;
      const res = await fetch(url);
      const data = await res.json();
      
      if (data.success) {
        setIsActivated(true);
        localStorage.setItem('sws_license_key', licenseKey);
      } else {
        setLicensingError(data.message || "Error al activar la licencia.");
      }
    } catch (err) {
      console.error("Error al activar licencia:", err);
      setLicensingError("Error de red. No se pudo conectar con el servidor de licencias.");
    } finally {
      setIsLicensingLoading(false);
    }
  };

  const logEndRef = useRef(null);
  const eventSourceRef = useRef(null);
  
  // Refs para evitar "stale closures" (cierres obsoletos) en el receptor SSE
  const leadsCountRef = useRef(0);
  const searchLimitRef = useRef(15);

  useEffect(() => {
    leadsCountRef.current = leadsCount;
  }, [leadsCount]);

  useEffect(() => {
    searchLimitRef.current = searchLimit;
  }, [searchLimit]);

  // Auto-scroll para los logs de la terminal
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Solicitar permiso de notificaciones locales al cargar la página
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  // Temporizador regresivo para el tiempo restante estimado
  useEffect(() => {
    let interval = null;
    if (isRunning && timeRemaining > 0) {
      interval = setInterval(() => {
        setTimeRemaining((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRunning, timeRemaining]);

  // Función para disparar notificaciones de escritorio
  const sendDesktopNotification = (title, body) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          icon: '/logo.png'
        });
      } catch (err) {
        console.error("Error al lanzar la notificación:", err);
      }
    }
  };

  // Copia el teléfono al portapapeles y da feedback visual
  const handleCopyPhone = (phone, idx) => {
    if (!phone || phone === "-") return;
    navigator.clipboard.writeText(phone);
    setCopiedIndex(idx);
    setTimeout(() => {
      setCopiedIndex(null);
    }, 2000);
  };

  // Parsea un string de log de prospecto en un objeto estructurado
  const parseLeadMessage = (msg) => {
    try {
      const cleanMsg = msg.replace("[OBJETIVO SIN WEB]", "").trim();
      const parts = cleanMsg.split(" | ");
      const name = parts[0] || "Desconocido";
      
      let phone = "-";
      let address = "-";
      let instagram = "";
      let facebook = "";
      let maps = "";
      
      parts.forEach(part => {
        if (part.startsWith("Tel:")) {
          phone = part.replace("Tel:", "").trim() || "-";
        } else if (part.startsWith("Dir:")) {
          address = part.replace("Dir:", "").trim() || "-";
        } else if (part.startsWith("IG:")) {
          instagram = part.replace("IG:", "").trim();
        } else if (part.startsWith("FB:")) {
          facebook = part.replace("FB:", "").trim();
        } else if (part.startsWith("Maps:")) {
          maps = part.replace("Maps:", "").trim();
        }
      });
      
      return { name, phone, address, instagram, facebook, maps };
    } catch (err) {
      console.error("Error al parsear lead:", err);
      return null;
    }
  };

  // Conexión Server-Sent Events (SSE) para logs en tiempo real
  useEffect(() => {
    const eventSource = new EventSource('http://localhost:3001/api/search/stream');
    eventSourceRef.current = eventSource;

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        
        if (data.type === 'log') {
          setLogs((prev) => [...prev, { 
            time: new Date().toLocaleTimeString(), 
            text: data.message,
            status: data.status 
          }]);
          
          if (typeof data.leadsCount === 'number') {
            setLeadsCount(data.leadsCount);
          }

          if (data.message.includes("[OBJETIVO SIN WEB]")) {
            const parsedLead = parseLeadMessage(data.message);
            if (parsedLead) {
              setDiscoveredLeads((prev) => [...prev, parsedLead]);
            }
          }

          // Detectar conflicto de bloqueo de Excel para mostrar la alerta visual (libre de problemas de acentos)
          const lowerMsg = data.message.toLowerCase();
          const hasExcelConflict = lowerMsg.includes("excel") && (
            lowerMsg.includes("cerr") || 
            lowerMsg.includes("reintent") || 
            lowerMsg.includes("acceso") || 
            lowerMsg.includes("escritura") || 
            lowerMsg.includes("permiso") ||
            lowerMsg.includes("bloque")
          );

          if (hasExcelConflict) {
            setShowExcelAlert(true);
          } else if (lowerMsg.includes("guardados") || data.status === 'finished' || data.status === 'stopped') {
            setShowExcelAlert(false);
          }

          // Analizar el progreso del lote a partir de los logs
          if (data.message.includes("Consultando Google Maps para")) {
            const match = data.message.match(/\[(\d+)\/(\d+)\]/);
            if (match) {
              const current = parseInt(match[1]);
              const total = parseInt(match[2]);
              setCurrentKeywordIndex(current);
              setTotalKeywords(total);
              
              // Recalcular el tiempo estimado restante
              const remainingCount = total - current + 1;
              const timePerKeyword = 7 + 3 + (searchLimitRef.current * 3.2);
              setTimeRemaining(Math.round(remainingCount * timePerKeyword));
            }
          }

          // ✅ SI TERMINÓ O SE DETUVO: Restablecemos el estado del botón a Inactivo y notificamos
          if (data.status === 'finished') {
            setIsRunning(false);
            const totalLeads = typeof data.leadsCount === 'number' ? data.leadsCount : leadsCountRef.current;
            sendDesktopNotification(
              "🏁 ¡Búsqueda Completada!", 
              `La prospección finalizó con éxito. Se detectaron ${totalLeads} prospectos sin web en 'leads_sin_web.xlsx'.`
            );
          } else if (data.status === 'stopped') {
            setIsRunning(false);
            sendDesktopNotification(
              "⚠️ Búsqueda Detenida", 
              "El escaneo de prospectos ha sido detenido manualmente."
            );
          }
        } else if (data.type === 'status') {
          console.log("SSE Status:", data.message);
        }
      } catch (err) {
        console.error("Error al decodificar log de red:", err);
      }
    };

    eventSource.onerror = (err) => {
      console.error("Error de conexión con el backend. Reintentando...", err);
    };

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  const handleStart = async () => {
    // Solicitar permiso de notificaciones locales ante la interacción directa del usuario
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    const keywords = inputText
      .split('\n')
      .map(k => k.trim())
      .filter(k => k.length > 0);

    if (keywords.length === 0) {
      alert("Por favor, ingresá al menos una búsqueda (ej: Gimnasios en Villa Luro).");
      return;
    }

    setIsRunning(true);
    setLeadsCount(0);
    setDiscoveredLeads([]);
    setTotalKeywords(keywords.length);
    setCurrentKeywordIndex(1);
    const timePerKeyword = 7 + 3 + (searchLimit * 3.2);
    setTimeRemaining(Math.round(keywords.length * timePerKeyword));
    setLogs((prev) => [
      ...prev,
      { time: new Date().toLocaleTimeString(), text: `[SISTEMA] Iniciando lote de búsqueda para: ${keywords.join(', ')} (Límite: ${searchLimit})` }
    ]);

    try {
      const response = await fetch('http://localhost:3001/api/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ keywords, limit: searchLimit })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Error en el servidor de control.');
      }
    } catch (err) {
      setLogs((prev) => [
        ...prev,
        { time: new Date().toLocaleTimeString(), text: `[ERROR] No se pudo comunicar con el motor de scraping: ${err.message}` }
      ]);
      setIsRunning(false);
    }
  };

  const handleStop = async () => {
    try {
      const response = await fetch('http://localhost:3001/api/search/stop', {
        method: 'POST'
      });
      const data = await response.json();
      setIsRunning(data.active);
    } catch (err) {
      console.error("Error al detener el scraper:", err);
      setIsRunning(false);
    }
  };

  const clearLogs = () => {
    setLogs([{ time: new Date().toLocaleTimeString(), text: "Consola de logs reiniciada. Esperando órdenes..." }]);
  };

  if (!isActivated) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center font-sans p-4 relative overflow-hidden">
        {/* Glow Effects */}
        <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
        
        <div className="bg-slate-900/60 border border-slate-900 rounded-3xl p-8 max-w-md w-full shadow-2xl backdrop-blur-md relative z-10 flex flex-col gap-6">
          {/* Logo y Encabezado */}
          <div className="flex flex-col items-center text-center gap-3">
            <div className="w-16 h-16 rounded-2xl bg-slate-900 flex items-center justify-center border border-slate-800 shadow-inner overflow-hidden">
              <img src="logo.png" alt="Logo Scrap Web System" className="w-full h-full object-cover" />
            </div>
            
            <h1 className="text-xl font-bold bg-gradient-to-r from-cyan-400 to-indigo-400 bg-clip-text text-transparent">
              Scrap Web System
            </h1>
            <p className="text-xs text-slate-400">
              Ingresá tu clave de activación para acceder al sistema de prospección.
            </p>
          </div>

          {/* Formulario */}
          <form onSubmit={handleActivate} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Clave de Licencia</label>
              <input
                type="text"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder="SWS-XXXX-XXXX-XXXX"
                className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500 transition-all font-mono"
                disabled={isLicensingLoading}
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[9px] text-slate-500 uppercase tracking-wider font-semibold">ID del Dispositivo (Hardware UUID)</span>
              <span className="text-xs font-mono text-slate-400 bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-900 break-all select-all flex items-center justify-between">
                {deviceId || "Obteniendo ID..."}
                <button
                  type="button"
                  onClick={() => {
                    if (deviceId) {
                      navigator.clipboard.writeText(deviceId);
                      alert("ID copiado al portapapeles");
                    }
                  }}
                  className="text-[10px] text-cyan-400 hover:text-cyan-300 font-sans font-normal ml-2 cursor-pointer border-none bg-transparent"
                >
                  Copiar
                </button>
              </span>
            </div>

            {licensingError && (
              <div className="bg-rose-950/20 border border-rose-500/20 text-rose-400 text-xs px-4 py-3 rounded-xl flex items-center gap-2">
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span>{licensingError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLicensingLoading}
              className="w-full bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-semibold text-sm py-3 px-4 rounded-xl transition-all shadow-lg shadow-cyan-500/10 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 cursor-pointer mt-2 border-none"
            >
              {isLicensingLoading ? (
                <>
                  <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  <span>Verificando...</span>
                </>
              ) : (
                <span>Activar Licencia</span>
              )}
            </button>

            {/* Bypass para desarrollo fácil */}
            {(GOOGLE_SCRIPT_URL === "URL_DE_TU_APPS_SCRIPT_AQUI" || !GOOGLE_SCRIPT_URL) && (
              <button
                type="button"
                onClick={() => {
                  setIsActivated(true);
                  localStorage.setItem('sws_license_key', "DEV-BYPASS-KEY");
                }}
                className="w-full border border-slate-800 bg-transparent hover:bg-slate-800/30 text-slate-400 font-medium text-xs py-2.5 px-4 rounded-xl transition-all cursor-pointer text-center"
              >
                🛠️ Bypass de Desarrollo (Sin Apps Script)
              </button>
            )}
          </form>

          <div className="text-[10px] text-center text-slate-600 border-t border-slate-900 pt-4 flex flex-col gap-1">
            <span>Para soporte o adquirir una clave válida:</span>
            <span className="font-semibold text-slate-500">soporte@scrapwebsystem.com</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-cyan-500/30 overflow-x-hidden">
      
      {/* Background Decorative Glows */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-cyan-500/5 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-indigo-500/5 rounded-full blur-[150px] pointer-events-none"></div>

      {/* Navigation Header */}
      <header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur-md sticky top-0 z-40 px-6 py-4 flex items-center justify-between shadow-md shadow-black/20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center border border-slate-800 shadow-inner overflow-hidden">
            <img src="logo.png" alt="Logo Scrap Web System" className="w-full h-full object-cover" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-100 to-cyan-400 bg-clip-text text-transparent">
              Scrap Web System
            </h1>
            <p className="text-xs text-slate-400 font-mono">Buscador y Extractor de Prospectos Sin Web // Google Maps Outbound</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 text-xs font-mono bg-slate-900/60 px-3 py-1.5 rounded-lg border border-slate-800">
            <span className="text-slate-500">EXCEL DESTINO:</span>
            <span className="text-cyan-400">leads_sin_web.xlsx</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1.5 rounded-full border border-slate-800/80 font-semibold shadow-sm shadow-black/10">
            <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-cyan-500 animate-pulse' : 'bg-slate-600'}`}></span>
            <span className="text-[10px] font-mono text-slate-300 uppercase tracking-wider">
              {isRunning ? 'Escaneando' : 'Inactivo'}
            </span>
          </div>
          {/* Botón de Información / Manual de Uso */}
          <button 
            onClick={() => setShowHelp(true)}
            className="w-9 h-9 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 flex items-center justify-center border border-cyan-500/20 hover:border-cyan-500/40 transition-all cursor-pointer relative group"
            title="Ver Manual de Uso"
          >
            <svg className="w-5 h-5 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span className="absolute top-10 right-0 scale-0 transition-all rounded bg-slate-900 p-2 text-xs text-slate-200 group-hover:scale-100 whitespace-nowrap shadow-xl border border-slate-850 z-50">
              Manual de Uso
            </span>
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 relative z-10">
        
        {/* Left Column: Input, Controls & Metrics (2/3 width) */}
        <section className="lg:col-span-2 flex flex-col gap-6">
          
          {/* Card: Configuration */}
          <div className="bg-slate-900/60 border border-slate-900 rounded-2xl p-6 backdrop-blur-md shadow-xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-md font-semibold text-slate-200 flex items-center gap-2">
                <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                Criterios de Prospección (Nicho en Zona)
              </h2>
              <span className="text-xs text-slate-500 font-mono">Ejecuta varias búsquedas poniendo una por línea</span>
            </div>
            
            <textarea
              className="w-full h-44 bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-slate-200 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500/50 transition-all resize-none shadow-inner"
              placeholder="Ingresá los criterios de búsqueda (ej:&#10;Gimnasios en Villa Luro&#10;Ferreterias en Liniers&#10;Restaurantes en Palermo)"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isRunning}
            />

            {/* Control de Límite de Resultados */}
            <div className="flex flex-col sm:flex-row gap-4 items-end bg-slate-950/40 p-4 rounded-xl border border-slate-900/80 shadow-inner">
              <div className="flex-1 flex flex-col gap-1.5 w-full">
                <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider">
                  Resultados a escanear por criterio
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={searchLimit}
                    onChange={(e) => setSearchLimit(Math.max(1, parseInt(e.target.value) || 15))}
                    className="w-32 bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-cyan-400 font-mono text-sm focus:outline-none focus:border-cyan-500/50 shadow-inner"
                    disabled={isRunning}
                  />
                  <span className="text-xs text-slate-500 italic">
                    * Google Maps carga hasta ~120 como máximo. Recomendado: entre 15 y 50 por búsqueda.
                  </span>
                </div>
              </div>
            </div>

            <div className="flex gap-4">
              {!isRunning ? (
                <button
                  onClick={handleStart}
                  className="flex-1 bg-cyan-500 hover:bg-cyan-600 active:bg-cyan-700 text-slate-950 font-bold py-3.5 px-6 rounded-xl transition-all duration-200 shadow-lg shadow-cyan-500/10 flex items-center justify-center gap-2 hover:scale-[1.01] cursor-pointer"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  </svg>
                  Iniciar Escaneo en Maps
                </button>
              ) : (
                <button
                  onClick={handleStop}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-bold py-3.5 px-6 rounded-xl transition-all duration-200 shadow-lg shadow-rose-600/10 flex items-center justify-center gap-2 hover:scale-[1.01] cursor-pointer"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 10h6v4H9z" />
                  </svg>
                  Detener Escaneo
                </button>
              )}
            </div>
          </div>
 
          {/* Grid Layout for Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Metric Card: Counter */}
            <div className="bg-slate-900/60 border border-slate-900 rounded-2xl p-6 flex flex-col justify-between backdrop-blur-md shadow-xl relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-4 opacity-5 text-cyan-400 group-hover:scale-110 transition-transform duration-300">
                <svg className="w-32 h-32" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
                  <path fillRule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3z" clipRule="evenodd" />
                </svg>
              </div>
              <div>
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400">Prospectos Sin Web Detectados</span>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className={`text-6xl font-extrabold font-mono tracking-tight text-cyan-400 transition-all duration-300 ${isRunning ? 'scale-105' : ''}`}>
                    {leadsCount}
                  </span>
                  <span className="text-cyan-500/60 font-semibold text-lg">leads</span>
                </div>
              </div>
              <div className="mt-4 border-t border-slate-800/60 pt-4 flex justify-between items-center text-xs text-slate-400">
                <span>Guardado de seguridad activo</span>
                <span className="flex items-center gap-1.5 text-cyan-400">
                  <span className="w-2 h-2 bg-cyan-400 rounded-full animate-ping"></span>
                  leads_sin_web.xlsx
                </span>
              </div>
            </div>

            {!isRunning ? (
              <div className="bg-slate-900/60 border border-slate-900 rounded-2xl p-6 flex flex-col justify-between backdrop-blur-md shadow-xl">
                <div>
                  <span className="text-xs font-mono uppercase tracking-wider text-slate-400">Filtro de Prospección</span>
                  <div className="mt-4 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-400">Filtro de Sitio Web</span>
                      <span className="text-sm font-semibold text-cyan-400">SOLO SIN WEB PROPIA</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-400">Extracción de Redes</span>
                      <span className="text-sm font-semibold text-cyan-400">Instagram / Facebook</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-400">Límite Configurado</span>
                      <span className="text-sm font-semibold text-cyan-400">{searchLimit} resultados/query</span>
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-slate-800/60 pt-4 text-xs text-slate-400 flex items-center justify-between">
                  <span>Evitar Duplicados</span>
                  <span className="font-mono text-slate-300">AUTO-SKIP ACTIVO</span>
                </div>
              </div>
            ) : (
              <div className="bg-slate-900/60 border border-slate-900 rounded-2xl p-6 flex flex-col justify-between backdrop-blur-md shadow-xl border-l-2 border-l-cyan-500/50">
                <div>
                  <span className="text-xs font-mono uppercase tracking-wider text-cyan-400 font-bold">Progreso de Búsqueda</span>
                  <div className="mt-4 space-y-4">
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-slate-400 uppercase tracking-wider">Criterios procesados:</span>
                      <span className="text-xs font-semibold text-white font-mono bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-500/20">
                        {currentKeywordIndex} / {totalKeywords}
                      </span>
                    </div>
                    
                    {/* Barra de progreso visual */}
                    <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-850">
                      <div 
                        className="bg-gradient-to-r from-cyan-400 to-indigo-500 h-full rounded-full transition-all duration-500 shadow-md shadow-cyan-500/20"
                        style={{ width: `${totalKeywords > 0 ? Math.round((currentKeywordIndex / totalKeywords) * 100) : 0}%` }}
                      ></div>
                    </div>

                    <div className="flex flex-col gap-1.5 mt-2 bg-slate-950/40 p-3 rounded-xl border border-slate-900/80 shadow-inner">
                      <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Tiempo Estimado Restante:</span>
                      <span className="text-lg font-bold font-mono text-cyan-400 tracking-tight">
                        {timeRemaining > 0 ? (
                          `${Math.floor(timeRemaining / 60)}m ${timeRemaining % 60}s`
                        ) : (
                          "Calculando o Finalizando..."
                        )}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-slate-800/60 pt-4 text-xs text-slate-400 flex items-center justify-between">
                  <span>Procesamiento Secuencial</span>
                  <span className="font-mono text-cyan-400/80 animate-pulse text-[10px] uppercase tracking-widest font-bold">Buscando...</span>
                </div>
              </div>
            )}

          </div>

          {/* Tarjeta: Tabla de Prospectos en Tiempo Real */}
          <div className="bg-slate-900/60 border border-slate-900 rounded-2xl p-6 backdrop-blur-md shadow-xl flex flex-col gap-4 mt-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isRunning ? 'bg-cyan-400' : 'bg-slate-500'}`}></span>
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${isRunning ? 'bg-cyan-500' : 'bg-slate-600'}`}></span>
                </span>
                Prospectos Detectados (En Vivo)
              </h2>
              <span className="text-xs font-mono text-cyan-400 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-500/10">
                {discoveredLeads.length} leads
              </span>
            </div>

            {discoveredLeads.length === 0 ? (
              <div className="h-32 flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-850 rounded-xl bg-slate-950/20 p-4">
                <svg className="w-6 h-6 opacity-25 mb-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
                <p className="text-[11px] font-mono">Esperando escaneo... Los prospectos sin web aparecerán aquí.</p>
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-850 bg-slate-950/30 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
                <table className="w-full text-left border-collapse text-[11px] font-mono">
                  <thead>
                    <tr className="border-b border-slate-850 bg-slate-900/40 sticky top-0 text-slate-400 uppercase text-[9px] tracking-wider">
                      <th className="p-2.5">Nombre</th>
                      <th className="p-2.5">Teléfono</th>
                      <th className="p-2.5">Dirección</th>
                      <th className="p-2.5 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-850/40 text-slate-350">
                    {discoveredLeads.map((lead, idx) => (
                      <tr key={idx} className="hover:bg-slate-900/20 transition-colors">
                        <td className="p-2.5 font-semibold text-white truncate max-w-[130px]" title={lead.name}>
                          {lead.name}
                        </td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className={lead.phone !== "-" ? "text-cyan-400" : "text-slate-500"}>
                              {lead.phone}
                            </span>
                            {lead.phone !== "-" && (
                              <button
                                onClick={() => handleCopyPhone(lead.phone, idx)}
                                className={`p-0.5 rounded transition-all cursor-pointer ${
                                  copiedIndex === idx 
                                    ? "bg-emerald-500/20 text-emerald-400" 
                                    : "bg-slate-850 hover:bg-slate-850 text-slate-400 hover:text-white"
                                }`}
                                title="Copiar Teléfono"
                              >
                                {copiedIndex === idx ? (
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                                  </svg>
                                ) : (
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m-5 4h6m-6 4h6m-6 4h4" />
                                  </svg>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5 truncate max-w-[150px]" title={lead.address}>
                          {lead.address}
                        </td>
                        <td className="p-2.5">
                          <div className="flex justify-center items-center gap-1.5">
                            {lead.instagram && (
                              <a 
                                href={lead.instagram} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="w-5.5 h-5.5 rounded bg-pink-500/10 hover:bg-pink-500/20 border border-pink-500/15 hover:border-pink-500/30 text-pink-400 flex items-center justify-center transition-all cursor-pointer"
                                title="Ver Instagram"
                              >
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" strokeWidth="2"/>
                                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" strokeWidth="2"/>
                                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" strokeWidth="2.5"/>
                                </svg>
                              </a>
                            )}
                            {lead.facebook && (
                              <a 
                                href={lead.facebook} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="w-5.5 h-5.5 rounded bg-blue-600/10 hover:bg-blue-600/20 border border-blue-600/15 hover:border-blue-600/30 text-blue-400 flex items-center justify-center transition-all cursor-pointer"
                                title="Ver Facebook"
                              >
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeWidth="2" strokeLinecap="round" d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" />
                                </svg>
                              </a>
                            )}
                            {lead.maps && (
                              <a 
                                href={lead.maps} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="w-5.5 h-5.5 rounded bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/15 hover:border-cyan-500/30 text-cyan-400 flex items-center justify-center transition-all cursor-pointer"
                                title="Ver en Maps"
                              >
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </section>

        {/* Right Column: Real-time Terminal Log (1/3 width) */}
        <section className="bg-slate-950 border border-slate-900 rounded-2xl flex flex-col h-[630px] overflow-hidden shadow-2xl relative">
          
          {/* Terminal Top Bar */}
          <div className="bg-slate-950 px-4 py-3.5 border-b border-slate-900 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <span className="flex gap-1.5">
                <span className="w-3 h-3 rounded-full bg-rose-500/40"></span>
                <span className="w-3 h-3 rounded-full bg-amber-500/40"></span>
                <span className="w-3 h-3 rounded-full bg-cyan-500/40"></span>
              </span>
              <span className="text-xs font-mono text-slate-400 font-semibold uppercase tracking-wider ml-2">Consola de Escaneo</span>
            </div>
            <button 
              onClick={clearLogs}
              className="text-xs text-slate-500 hover:text-slate-300 font-mono transition-colors border border-slate-900 px-2 py-1 rounded bg-slate-900/30 hover:bg-slate-900/80 cursor-pointer"
            >
              Limpiar
            </button>
          </div>

          {/* Console Output Log Box */}
          <div className="flex-1 p-4 overflow-y-auto font-mono text-[11px] leading-relaxed space-y-2 bg-slate-950 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
            {logs.map((log, index) => {
              let textClass = "text-slate-300";
              if (log.text.includes("[OBJETIVO SIN WEB]")) {
                textClass = "text-cyan-400 font-semibold bg-cyan-950/20 py-0.5 px-1 border-l-2 border-cyan-500 rounded-r";
              } else if (
                log.status === 'finished' || 
                log.status === 'stopped' || 
                log.text.toLowerCase().includes("finalizada") || 
                log.text.toLowerCase().includes("finalizado") || 
                log.text.toLowerCase().includes("detenida") || 
                log.text.toLowerCase().includes("detenido")
              ) {
                // ✅ RESALTADO PREMIUM PARA FINALIZACIÓN O DETENCIÓN EN CONSOLA (DISEÑO MÁS VISIBLE Y RESALTADO)
                const isSuccess = log.status === 'finished' || 
                                  log.text.toLowerCase().includes("finalizada") || 
                                  log.text.toLowerCase().includes("finalizado");
                if (isSuccess) {
                  textClass = "text-emerald-400 font-bold bg-emerald-950/40 py-2 px-3 border border-emerald-500/20 border-l-4 border-l-emerald-500 rounded-r my-2.5 block shadow-lg shadow-emerald-950/20 text-xs uppercase tracking-wide";
                } else {
                  textClass = "text-amber-400 font-bold bg-amber-950/40 py-2 px-3 border border-amber-500/20 border-l-4 border-l-amber-500 rounded-r my-2.5 block shadow-lg shadow-amber-950/20 text-xs uppercase tracking-wide";
                }
              } else if (log.text.includes("[SISTEMA]")) {
                textClass = "text-indigo-400 font-semibold";
              } else if (log.text.includes("[ERROR]")) {
                textClass = "text-rose-400 font-bold bg-rose-950/20 py-0.5 px-1 border-l-2 border-rose-500 rounded-r";
              } else if (log.text.startsWith("===") || log.text.startsWith("Resumen")) {
                textClass = "text-amber-400 font-semibold py-1 border-y border-slate-900 my-1 block bg-slate-900/10";
              } else if (log.text.includes("[Saltado")) {
                textClass = "text-slate-500 italic";
              } else if (log.text.includes("[Con Web]")) {
                textClass = "text-slate-400";
              }

              return (
                <div key={index} className="flex gap-2.5 items-start hover:bg-slate-900/20 px-1 py-0.5 rounded transition-all">
                  <span className="text-slate-700 select-none text-[10px]">{log.time}</span>
                  <span className={textClass}>{log.text}</span>
                </div>
              );
            })}
            <div ref={logEndRef} />
          </div>

        </section>

      </main>

      {/* MANUAL DE USO LATERAL (SLIDE-IN DRAWER) */}
      <div 
        className={`fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 transition-opacity duration-300 ${
          showHelp ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setShowHelp(false)}
      >
        <div 
          className={`fixed top-0 right-0 h-screen w-full md:w-[480px] bg-slate-900 border-l border-slate-800 p-6 shadow-2xl flex flex-col justify-between transform transition-transform duration-300 ease-in-out ${
            showHelp ? 'translate-x-0' : 'translate-x-full'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header Manual */}
          <div className="flex justify-between items-center border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2 text-cyan-400">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
              <h3 className="text-md font-bold uppercase tracking-wider">Manual de Uso - Scrap Web</h3>
            </div>
            <button 
              onClick={() => setShowHelp(false)}
              className="text-slate-400 hover:text-slate-200 text-sm font-mono border border-slate-800 rounded px-2.5 py-1 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cerrar
            </button>
          </div>

          {/* Contenido del Manual */}
          <div className="flex-1 overflow-y-auto py-6 space-y-6 text-sm text-slate-300 leading-relaxed pr-2 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
            
            {/* Sección 1 */}
            <div className="space-y-2">
              <h4 className="font-bold text-white text-xs uppercase tracking-wider text-cyan-400">1. ¿Qué es Scrap Web System?</h4>
              <p>
                Es una herramienta inteligente diseñada para el área de ventas outbound. Su objetivo es escanear locales físicos registrados en Google Maps dentro de una zona geográfica, identificar cuáles <strong>no tienen una página web oficial propia</strong> y recolectar sus teléfonos y perfiles de redes sociales para contactarlos directamente.
              </p>
            </div>

            {/* Sección 2 */}
            <div className="space-y-3">
              <h4 className="font-bold text-white text-xs uppercase tracking-wider text-cyan-400">2. El Flujo de Escaneo</h4>
              <ol className="list-decimal list-inside space-y-2 text-slate-300">
                <li>
                  <strong className="text-white">Entrada de datos:</strong> Ingresás la categoría y zona en la caja de texto (ej: <code>Ferreterias en Liniers</code>). Podés poner varios criterios por línea.
                </li>
                <li>
                  <strong className="text-white">Límite de Resultados:</strong> Elegí cuántos locales comerciales querés escanear por cada palabra clave que pongas. Maps buscará hasta alcanzar ese límite.
                </li>
                <li>
                  <strong className="text-white">Búsqueda en Maps:</strong> Se abre Chromium de forma visible y realiza la búsqueda.
                </li>
                <li>
                  <strong className="text-white">Filtro de web oficial:</strong> Si el local tiene un sitio corporativo propio, se marca "Con Web". Si no tiene web, o su sitio web apunta a Instagram/Facebook, se considera un <strong>prospecto sin web</strong>.
                </li>
                <li>
                  <strong className="text-white">Extracción de redes y teléfono:</strong> Extrae el teléfono de Maps y busca enlaces de redes sociales (Instagram/Facebook) en la ficha para tu contacto.
                </li>
              </ol>
            </div>

            {/* Sección 3 */}
            <div className="space-y-2">
              <h4 className="font-bold text-white text-xs uppercase tracking-wider text-cyan-400">3. El Archivo Excel Resultante</h4>
              <p>
                Los datos se guardan al final de la planilla <strong><code>leads_sin_web.xlsx</code></strong> en tu carpeta de proyectos.
              </p>
              <ul className="list-disc list-inside space-y-1.5 text-slate-300">
                <li><strong className="text-white">Zebra Striping:</strong> Filas gris y blanco alternadas para mejor lectura.</li>
                <li><strong className="text-white">Menú Desplegable:</strong> Al hacer clic en las celdas de la columna A (Categoría), se despliega una lista para que elijas o reclasifiques el rubro.</li>
                <li><strong className="text-white">Filtros Activos:</strong> Cabeceras con autofiltro para ordenar y buscar al instante.</li>
                <li><strong className="text-white">Enlaces cliqueables:</strong> Las redes y mapas están en azul con formato de link directo.</li>
              </ul>
            </div>

            {/* Sección 4 */}
            <div className="space-y-2">
              <h4 className="font-bold text-white text-xs uppercase tracking-wider text-cyan-400">4. Reglas Críticas de Funcionamiento</h4>
              <ul className="list-disc list-inside space-y-2 text-rose-300">
                <li>
                  <strong className="text-white">Cerrar el Excel:</strong> Antes de iniciar una búsqueda, <strong>asegurate de cerrar el archivo Excel</strong>. Si está abierto en Microsoft Excel, Windows bloqueará la escritura (el script te avisará en la terminal para que lo cierres y presiones ENTER para guardar sin perder datos).
                </li>
                <li>
                  <strong className="text-white">Cookies y CAPTCHA:</strong> No cierres la ventana del navegador que se abre y resolvé el consentimiento de cookies si aparece.
                </li>
                <li>
                  <strong className="text-white">No Duplicados:</strong> Si un local ya existe con el mismo nombre en la planilla, se saltará automáticamente.
                </li>
              </ul>
            </div>

          </div>

          {/* Footer Manual */}
          <div className="border-t border-slate-800 pt-4 text-center text-[10px] text-slate-500 font-mono">
            Scrap Web System // Manual v1.0.0
          </div>

        </div>
      </div>

      {/* ALERTA MODAL OVERLAY PARA EXCEL BLOQUEADO */}
      {showExcelAlert && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-amber-500 rounded-2xl p-6 max-w-md w-full shadow-2xl shadow-amber-500/10 flex flex-col items-center text-center gap-4 relative overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Ambient amber glow */}
            <div className="absolute -top-12 -left-12 w-24 h-24 bg-amber-500/10 rounded-full blur-2xl pointer-events-none"></div>
            
            <div className="w-16 h-16 rounded-full bg-amber-500/10 flex items-center justify-center border border-amber-500/20 text-amber-400 animate-pulse">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            
            <h3 className="text-lg font-bold text-white uppercase tracking-wider">Planilla de Excel Abierta</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              El archivo <code className="text-cyan-400 font-mono bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">leads_sin_web.xlsx</code> está abierto en Excel y Windows bloquea la escritura.
            </p>
            <p className="text-xs text-amber-400 font-semibold bg-amber-950/20 border border-amber-500/15 py-2.5 px-3.5 rounded-lg w-full">
              👉 Por favor, CERRÁ la planilla en Microsoft Excel. El sistema guardará los datos automáticamente en cuanto la cierres.
            </p>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-900 py-4 px-6 text-center text-xs text-slate-600 font-mono bg-slate-950/40 relative z-10">
        Scrap Web System &copy; 2026 // Diseñado para Prospección Web Local
      </footer>

    </div>
  );
}

export default App;
