# Scrap Web System — Manual de Marca y Documentación Técnica

> **Versión:** 2.0 · **Autor:** Joaquín Gil Apesteguia (JoaTech)  
> **Identidad:** *Field Cartography & Outbound Intelligence*

---

## 1. Propósito y Posicionamiento de Marca

**Scrap Web System** es una suite de escritorio para Windows (Electron + Node.js/Express + Python/Playwright) enfocada exclusivamente en **prospección comercial geolocalizada**: detecta comercios reales en Google Maps que **no poseen sitio web activo**, extrae sus canales de contacto directo y genera una planilla Excel lista para prospección comercial sin pagar cuotas de Google Places API ni suscripciones mensuales.

### Personalidad de Marca
- **Precisión instrumental:** cada dato exportado responde a una verificación técnica concreta (resolución de ficha, chequeo de sitio web, deduplicación por nombre).
- **Claridad operativa:** frente a plataformas genéricas opacas, la interfaz muestra en tiempo real qué busca, qué descarta y qué exporta.
- **Identidad propia:** estética editorial luminosa combinada con consolas técnicas de alto contraste, diferenciada de paletas oscuras azul/cian genéricas.

---

## 2. Sistema de Logotipo

### Concepto del Símbolo
El isotipo combina tres elementos del flujo real de la aplicación:
1. **Puntero Geográfico (Map Pin):** referencia directa a la ubicación comercial en mapa.
2. **Retícula de Escaneo (Crosshair / Radar):** barrido automatizado por cuadrícula y scroll en resultados.
3. **Nodos / Barras Estructuradas:** conversión de información dispersa en filas limpias de hoja de cálculo.

### Reglas de Uso
- **Área de respeto mínima:** equivalente a `0.5x` el ancho del contenedor del icono alrededor de todo el perímetro.
- **Tamaño mínimo legible:** `24×24 px` en favicon (`icon.ico`), `34×34 px` en barra de navegación, `64×64 px` en fichas de documentación.
- **Prohibiciones:** no estirar proporciones, no aplicar brillos neon difusos ni cambiar el verde esmeralda/ámbar principal por cian o violeta.

---

## 3. Paleta Cromática Oficial

| Token CSS | Nombre | Hex | Rol en la Interfaz |
|---|---|---|---|
| `--bg-canvas` | Alabastro Técnico | `#F6F7F4` | Fondo editorial principal de lectura cómoda |
| `--bg-surface` | Blanco Papel | `#FFFFFF` | Tarjetas de producto, tablas, documentación y pricing |
| `--bg-muted` | Gris Mineral | `#ECEFEA` | Superficies secundarias, pills y cabeceras de tabla |
| `--bg-ink` | Carbón Botánico | `#0D1512` | Terminales SSE, consolas en vivo, código y contraste oscuro |
| `--ink-primary` | Grafito Profundo | `#111C18` | Titulares (`h1`–`h3`) y texto de alto énfasis |
| `--ink-secondary` | Pizarra Neutra | `#475550` | Párrafos descriptivos y documentación técnica |
| `--accent-emerald` | Esmeralda Señal | `#059669` | Acción primaria, estados activos, exportación XLSX/Sheets |
| `--accent-emerald-bright` | Esmeralda Vivo | `#10B981` | Logs exitosos dentro de terminales oscuras y badges activos |
| `--accent-amber` | Ámbar Oportunidad | `#D97706` / `#F59E0B` | Etiquetas de oportunidad (`SIN WEB · LEAD CALIFICADO`) |
| `--border-hairline` | Trazo Cartográfico | `#D8DFDA` | Bordes finos de 1px en tarjetas y retículas arquitectónicas |

---

## 4. Sistema Tipográfico

- **Display / Titulares (`--font-display`):** `Space Grotesk` (pesos `600`, `700`) — tracking ajustado (`-0.025em`) para firmeza editorial.
- **Cuerpo / UI (`--font-sans`):** `Plus Jakarta Sans` (pesos `400`, `500`, `600`, `700`) — alta legibilidad en bloques técnicos y formularios.
- **Telemetría / Datos (`--font-mono`):** `JetBrains Mono` (pesos `400`, `600`) — logs SSE, coordenadas, rutas de archivo, columnas XLSX y códigos de licencia.

---

## 5. Lenguaje Gráfico y Fondos Temáticos

1. **Retícula Cartográfica Arquitectónica:** trazos de manzanas urbanas, contornos sutiles topográficos y coordenadas reales en baja opacidad sobre fondo `#F6F7F4`.
2. **Marcadores Técnicos de Sección:** micro-etiquetas tipo `[ MAPS ]`, `[ DNS ]`, `[ SSE ]`, `[ .XLSX ]` que anclan visualmente cada etapa del pipeline.
3. **Regla de Contraste Funcional:** la información comercial y documental vive sobre papel limpio (`#FFFFFF` / `#F6F7F4`), mientras que la ejecución técnica (consola SSE, logs de Playwright y snippets de configuración) vive dentro de paneles `#0D1512`.

---

## 6. Documentación Técnica del Sistema

### 6.1 Arquitectura por Capas

```text
Electron Shell (main.js + preload.js IPC DeviceUUID)
   │
   ├── Frontend Desktop (frontend/ · React + Vite + Tailwind CSS)
   │      ├── Gestión de palabras clave y límite por búsqueda
   │      ├── Activación y validación de licencia hardware (UUID)
   │      └── Lector en vivo por Server-Sent Events (SSE)
   │
   ├── Backend Local Express (backend/server.js · Puerto 3001)
   │      ├── POST /api/search        -> Inicia cola de keywords (aborta sesión previa si existe)
   │      ├── GET  /api/search/stream -> Stream SSE tiempo real hacia la UI
   │      ├── scraperService.js       -> Resuelve Python / buscador_prospectos.exe y Excel path
   │      └── sheetsService.js        -> Buffer de 50 filas hacia Google Sheets API v4
   │
   └── Motor Extractor Python (buscador_prospectos.py -> buscador_prospectos.exe)
          ├── Playwright Chromium     -> Navegación Google Maps, espera inicial (cookies/CAPTCHA) y scroll feed
          ├── Filtro Sin Web          -> Evalúa presencia de URL comercial vs fichas sin sitio
          ├── Deduplicación           -> Lee nombres previos en 'Prospectos Sin Web' antes de escribir
          └── Exportación OpenPyXL    -> Genera leads_sin_web.xlsx estilizado con DataValidation e hipervínculos
```

### 6.2 Estructura Exacta del Archivo Exportado (`leads_sin_web.xlsx`)

El motor genera o actualiza la pestaña **`Prospectos Sin Web`** con el siguiente esquema de **7 columnas**:

| Columna | Campo | Formato Aplicado |
|---|---|---|
| `A` | `Categoria` | Lista desplegable (`DataValidation`: Gimnasios, Ferreterías, Restaurantes, Peluquerías, Inmobiliarias, Locales, Estéticas, Otros) |
| `B` | `Nombre` | Texto alineado a izquierda + clave de deduplicación insensible a mayúsculas |
| `C` | `Telefono` | Número telefónico / WhatsApp o `-` si no figura |
| `D` | `Direccion` | Dirección física del local en Maps |
| `E` | `Instagram` | Fórmula `=HYPERLINK(url, "Instagram")` estilizada |
| `F` | `Facebook` | Fórmula `=HYPERLINK(url, "Facebook")` estilizada |
| `G` | `Enlace_Maps` | Fórmula `=HYPERLINK(url, "Ver en Maps")` directo a la ficha |

Incluye manejo seguro de `PermissionError`: si el usuario dejó abierto `leads_sin_web.xlsx` en Excel durante una corrida, el proceso reintenta automáticamente sin perder los leads en memoria.

### 6.3 Licenciamiento por Hardware (`licensing/licensing_api.js`)
- `preload.js` expone `window.electronAPI.getDeviceUuid()` para leer el identificador único del equipo Windows.
- `licensing_api.js` (Google Apps Script sobre hoja `Licencias` con columnas `Licencia | Estado | DeviceID | FechaActivacion`) soporta acciones `activate` y `check`, bloqueando una clave ya asociada a otro equipo.
- La pasarela web (`landing/`) se integra con `/api/create-preference` y `/api/simulate-webhook` en el servidor auxiliar de licenciamiento.
