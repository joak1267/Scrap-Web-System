# Scrap Web System (Outbound Scraper)

Herramienta de escritorio multiplataforma para **prospección comercial y extracción automatizada de leads**, diseñada con arquitectura desacoplada entre interfaz web moderna (**React + Vite + Tailwind**), empaquetado nativo (**Electron**), backend local (**Node.js / Express**) y automatización de scraping.

---

## Arquitectura y Stack

* **Desktop Shell:** Electron (`main.js`, `preload.js`, `electron-builder`)
* **Frontend:** React, Vite, Tailwind CSS (`frontend/`)
* **Backend Local:** Node.js / Express (`backend/server.js`) con servicios dedicados:
  * `scraperService.js` — orquestación de ejecución y captura de prospectos
  * `sheetsService.js` — procesamiento y exportación estructurada de resultados
* **Licenciamiento & Servidor:** módulos separados para validación de licencias (`licensing/`, `server/`) y landing de producto (`landing/`).

---

## Funcionalidades Principales

* **Prospección automatizada por rubro/ubicación:** automatiza la búsqueda de comercios y extracción de datos de contacto sin intervención manual.
* **Arquitectura modular por capas:** separación clara entre UI (`frontend/`), servicios de negocio (`backend/`), shell de escritorio (`main.js`) y control de licencias (`licensing/`).
* **Exportación lista para CRM / ventas:** genera salida estructurada de leads para seguimiento comercial.
* **Distribución de escritorio:** configurado con `electron-builder` para generar ejecutables portables/instalables.

---

## Instalación y Uso Local

### 1. Clonar el repositorio
```bash
git clone https://github.com/joak1267/Scrap-Web-System.git
cd Scrap-Web-System
```

### 2. Instalar dependencias (raíz, frontend y backend)
```bash
npm install
cd frontend && npm install && cd ..
cd backend && npm install && cd ..
```

### 3. Compilar frontend y levantar la aplicación Electron
```bash
npm run build:frontend
npm start
```

### 4. Empaquetar ejecutable de producción
```bash
npm run dist
```

---

## Estructura del Proyecto

```text
Scrap-Web-System/
├── main.js              # Proceso principal de Electron
├── preload.js           # Puente seguro IPC (preload)
├── frontend/            # Interfaz React + Vite + Tailwind CSS
├── backend/             # API local Node.js y servicios de scraping/exportación
├── licensing/           # Lógica de validación de licencias
├── server/              # Servidor auxiliar
└── landing/             # Landing page del producto
```

---

## Autor

**Joaquín Gil Apesteguia** · [GitHub](https://github.com/joak1267) · [Portafolio](https://portafolio-joa-tech.vercel.app/)
