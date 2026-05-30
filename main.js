const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { fork, exec } = require('child_process');
const url = require('url');

let mainWindow;
let backendProcess; // No se usa para fork en producción, pero lo mantenemos por compatibilidad de referencias
let frontendProcess;

// Función para obtener el UUID de la placa madre en Windows mediante PowerShell nativo
function getHardwareUuid() {
  return new Promise((resolve) => {
    const cmd = `powershell -ExecutionPolicy Bypass -Command "Get-CimInstance -ClassName Win32_ComputerSystemProduct | Select-Object -ExpandProperty UUID"`;
    exec(cmd, (error, stdout) => {
      if (error) {
        console.warn("[ELECTRON] Error ejecutando PowerShell para UUID, intentando wmic...", error.message);
        // Fallback a wmic
        exec('wmic csproduct get uuid', (wmicError, wmicStdout) => {
          if (wmicError) {
            console.error("[ELECTRON] Error con wmic también. Usando ID aleatorio persistente.");
            resolve("");
          } else {
            const lines = wmicStdout.split('\n');
            const uuid = lines[1] ? lines[1].trim() : "";
            resolve(uuid);
          }
        });
      } else {
        const uuid = stdout.trim();
        resolve(uuid);
      }
    });
  });
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createWindow() {
  const isDev = !app.isPackaged;
  
  // Ruta del icono adaptativa (desarrollo vs producción)
  const iconPath = isDev 
    ? path.join(__dirname, 'frontend', 'public', 'logo.png')
    : path.join(__dirname, 'frontend', 'dist', 'logo.png');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    title: "Scrap Web System",
    icon: iconPath,
    backgroundColor: "#020617", // slate-950
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (isDev) {
    // En desarrollo, cargamos el servidor de Vite
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    // En producción, cargamos el build estático de React
    mainWindow.loadFile(path.join(__dirname, 'frontend', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Iniciar el servidor Express del backend en el proceso principal de Electron
function startBackend() {
  const serverPath = path.join(__dirname, 'backend', 'server.js');
  console.log(`[ELECTRON] Levantando backend en el proceso principal: ${serverPath}`);
  
  // Convertimos la ruta absoluta a URL con esquema file:// para evitar fallos de ESM en Windows
  const serverURL = url.pathToFileURL(serverPath).href;

  import(serverURL)
    .then(() => {
      console.log('[ELECTRON] Backend Express cargado exitosamente en el proceso principal.');
    })
    .catch((err) => {
      console.error('[ELECTRON] Error crítico al cargar el backend en el proceso principal:', err);
    });
}

// Iniciar el servidor Vite del frontend en segundo plano (solo desarrollo)
function startFrontend() {
  const isDev = !app.isPackaged;
  if (!isDev) return;

  const frontendPath = path.join(__dirname, 'frontend');
  console.log(`[ELECTRON] Levantando frontend de desarrollo en: ${frontendPath}`);

  const { spawn } = require('child_process');
  frontendProcess = spawn('npm', ['run', 'dev'], { 
    cwd: frontendPath,
    shell: true,
    stdio: 'inherit'
  });

  frontendProcess.on('error', (err) => {
    console.error('[ELECTRON-FRONTEND-ERR] Error al levantar Vite:', err);
  });
}

// Evento listo de Electron
app.whenReady().then(async () => {
  // Registrar el manejador IPC para el UUID
  ipcMain.handle('get-device-uuid', async () => {
    const uuid = await getHardwareUuid();
    return uuid;
  });

  startBackend();
  
  const isDev = !app.isPackaged;
  if (isDev) {
    startFrontend();
    // Esperamos 2.5 segundos a que Vite y Express estén listos antes de levantar la ventana
    await wait(2500);
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Evento de cierre
app.on('window-all-closed', () => {
  // Matar proceso del frontend de desarrollo si existe
  if (frontendProcess) {
    frontendProcess.kill();
  }
  // El backend Express se detiene automáticamente ya que corre sobre este mismo hilo de Electron
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
