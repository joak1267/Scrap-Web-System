const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const { MercadoPagoConfig, Preference } = require('mercadopago');
const nodemailer = require('nodemailer');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({ origin: '*' })); // En producción limitar al FRONTEND_URL
app.use(express.json());

// Inicializar Mercado Pago
const mpClient = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN || 'APP_USR-8245596489376662-053020-f561ba85160cb7fae69e46a782e21245-12345678'
});

// Variable global de base de datos
let db;

// Conectar e Inicializar Base de Datos SQLite
async function initializeDatabase() {
  try {
    db = await open({
      filename: './sws_database.sqlite',
      driver: sqlite3.Database
    });

    // Crear la tabla de licencias si no existe
    await db.run(`
      CREATE TABLE IF NOT EXISTS licenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        license_key TEXT UNIQUE,
        buyer_email TEXT,
        hardware_id TEXT DEFAULT NULL,
        status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        used_at DATETIME DEFAULT NULL
      )
    `);
    
    console.log('Base de datos SQLite conectada e inicializada con éxito.');
  } catch (error) {
    console.error('Error al inicializar la base de datos SQLite:', error);
    process.exit(1);
  }
}

// Generador de Clave de Licencia SWS-XXXX-XXXX-XXXX
function generateLicenseKey() {
  const rand = () => Math.random().toString(36).substr(2, 4).toUpperCase();
  return `SWS-${rand()}-${rand()}-${rand()}`;
}

// Función de envío de Correo con Clave de Licencia
async function sendLicenseEmail(email, licenseKey) {
  // Configuración del transporte de email
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT) || 465,
    secure: process.env.SMTP_SECURE === 'true' || true,
    auth: {
      user: process.env.SMTP_USER || 'soporte.scrapwebsystem@gmail.com',
      pass: process.env.SMTP_PASS || 'abcdefghijklmnop'
    }
  });

  const mailOptions = {
    from: process.env.SMTP_FROM || `"Scrap Web System" <${process.env.SMTP_USER}>`,
    to: email,
    subject: 'Tu Clave de Licencia SWS - Scrap Web System',
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff; color: #0f172a;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h2 style="color: #06b6d4; margin: 0;">¡Gracias por tu compra!</h2>
          <p style="color: #64748b; margin-top: 5px;">Tu licencia perpetua de Scrap Web System está lista</p>
        </div>
        
        <p>Hola,</p>
        <p>Confirmamos el procesamiento de tu pago. A continuación tienes tu clave de activación de por vida para el extractor:</p>
        
        <div style="background-color: #0f172a; padding: 20px; border-radius: 8px; text-align: center; margin: 25px 0;">
          <span style="font-family: monospace; font-size: 24px; font-weight: bold; color: #22d3ee; letter-spacing: 2px;">
            ${licenseKey}
          </span>
        </div>

        <h3 style="color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Pasos para activar el software:</h3>
        <ol style="line-height: 1.6; padding-left: 20px;">
          <li>Descarga e instala el software <strong>Scrap Web System</strong> en tu PC Windows.</li>
          <li>Abre el programa e ingresa la clave de licencia indicada arriba en la ventana de activación.</li>
          <li>Presiona <strong>Validar</strong>. El sistema registrará tu equipo y la clave quedará enlazada a tu PC para siempre.</li>
        </ol>

        <div style="margin-top: 30px; background-color: #f8fafc; padding: 15px; border-radius: 8px; font-size: 13px; color: #475569;">
          <strong>Nota de soporte:</strong> Esta licencia es de pago único y perpetua para 1 PC. Si necesitas formatear, cambiar de máquina o tienes inconvenientes técnicos, contáctanos respondiendo a este email.
        </div>

        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 25px 0;">
        <p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 0;">
          Scrap Web System &copy; 2026 // Prospección Outbound de Alta Velocidad
        </p>
      </div>
    `
  };

  return transporter.sendMail(mailOptions);
}

// --- RUTAS DE LA API ---

// 1. Crear Preferencia de Pago de Mercado Pago
app.post('/api/create-preference', async (req, res) => {
  try {
    const preference = new Preference(mpClient);
    
    // Creación de la preferencia
    const result = await preference.create({
      body: {
        items: [
          {
            title: 'Scrap Web System - Licencia Perpetua',
            quantity: 1,
            unit_price: 40000, // Precio fijo acordado
            currency_id: 'ARS'
          }
        ],
        back_urls: {
          success: `${process.env.FRONTEND_URL || 'http://localhost:8082'}/index.html?payment=success`,
          failure: `${process.env.FRONTEND_URL || 'http://localhost:8082'}/index.html?payment=failure`,
          pending: `${process.env.FRONTEND_URL || 'http://localhost:8082'}/index.html?payment=pending`
        },
        auto_return: 'approved',
        notification_url: `${process.env.APP_URL}/api/webhook/mercadopago`
      }
    });

    res.json({
      success: true,
      init_point: result.init_point // Enlace para redireccionar al checkout
    });
  } catch (error) {
    console.error('Error al crear preferencia de Mercado Pago:', error);
    res.status(500).json({
      success: false,
      error: 'Error al generar la pasarela de pago seguro'
    });
  }
});

// 2. Webhook oficial de Mercado Pago (IPN)
app.post('/api/webhook/mercadopago', async (req, res) => {
  const { query } = req;
  const topic = query.topic || query.type;
  
  console.log(`Notificación Webhook recibida: ${topic} - ID: ${query.id || query['data.id']}`);

  try {
    if (topic === 'payment') {
      const paymentId = query.id || query['data.id'];
      
      // Consultar directamente a la API de Mercado Pago los detalles del pago
      const paymentResponse = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
        headers: {
          'Authorization': `Bearer ${process.env.MP_ACCESS_TOKEN || 'APP_USR-8245596489376662-053020-f561ba85160cb7fae69e46a782e21245-12345678'}`
        }
      });
      
      if (!paymentResponse.ok) {
        throw new Error(`Error en API de Mercado Pago: ${paymentResponse.statusText}`);
      }
      
      const payment = await paymentResponse.json();
      
      if (payment.status === 'approved') {
        const buyerEmail = payment.payer.email;
        const paidAmount = payment.transaction_amount;
        
        console.log(`Pago aprobado de $${paidAmount} ARS por el comprador: ${buyerEmail}`);
        
        // Generar clave única de licencia
        const licenseKey = generateLicenseKey();
        
        // Registrar en SQLite
        await db.run(
          'INSERT INTO licenses (license_key, buyer_email, status) VALUES (?, ?, ?)',
          [licenseKey, buyerEmail, 'active']
        );
        
        console.log(`Licencia SWS registrada con éxito en DB: ${licenseKey}`);
        
        // Despachar email (con try-catch interno para que fallos de SMTP no tumben el webhook)
        try {
          await sendLicenseEmail(buyerEmail, licenseKey);
          console.log(`Email de licencia enviado a: ${buyerEmail}`);
        } catch (emailError) {
          console.error('Error al enviar el email de la licencia:', emailError.message);
          console.log(`CRÍTICO: No se pudo mandar correo. Licencia guardada en DB: ${licenseKey} para ${buyerEmail}`);
        }
      }
    }
    
    // Responder siempre 200 a Mercado Pago para confirmar recepción
    res.status(200).send('OK');
  } catch (error) {
    console.error('Error procesando webhook de Mercado Pago:', error);
    res.status(500).send('Webhook Processing Error');
  }
});

// 3. Simulación de Webhook de Pago Aprobado (Muy útil para testing rápido local)
app.post('/api/simulate-webhook', async (req, res) => {
  const { email } = req.body;
  
  if (!email) {
    return res.status(400).json({ 
      success: false, 
      error: 'Debe ingresar el email del comprador' 
    });
  }

  try {
    const licenseKey = generateLicenseKey();
    
    // Guardar en la base de datos
    await db.run(
      'INSERT INTO licenses (license_key, buyer_email, status) VALUES (?, ?, ?)',
      [licenseKey, email, 'active']
    );
    
    console.log(`[SIMULACIÓN] Licencia registrada en DB: ${licenseKey} para ${email}`);

    // Intentar envío de correo
    let emailSent = true;
    let emailErrorMsg = null;
    try {
      await sendLicenseEmail(email, licenseKey);
    } catch (emailError) {
      emailSent = false;
      emailErrorMsg = emailError.message;
      console.warn('[SIMULACIÓN] No se pudo enviar el correo real (SMTP no configurado):', emailErrorMsg);
    }

    res.json({
      success: true,
      message: 'Simulación de pago e inserción en base de datos SQLite completada.',
      license_key: licenseKey,
      buyer_email: email,
      email_delivered: emailSent,
      email_error: emailErrorMsg
    });
  } catch (error) {
    console.error('Error en simulación:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Error interno en la simulación de pago' 
    });
  }
});

// 4. API de Validación de Licencias (Llamada desde el Software Extractor Instalado)
app.post('/api/validate-license', async (req, res) => {
  const { license_key, hardware_id } = req.body;

  if (!license_key || !hardware_id) {
    return res.status(400).json({
      success: false,
      error: 'Parámetros requeridos faltantes: license_key y hardware_id'
    });
  }

  try {
    // Buscar la licencia en la base de datos SQLite
    const license = await db.get(
      'SELECT * FROM licenses WHERE license_key = ?',
      [license_key]
    );

    // 1. Validar existencia
    if (!license) {
      return res.json({
        success: false,
        error: 'La clave de licencia ingresada no es válida o no existe.'
      });
    }

    // 2. Validar estado de la licencia
    if (license.status !== 'active') {
      return res.json({
        success: false,
        error: 'Esta licencia ha sido suspendida o desactivada.'
      });
    }

    // 3. Asociación de hardware de PC (Primera Activación)
    if (!license.hardware_id) {
      await db.run(
        'UPDATE licenses SET hardware_id = ?, used_at = CURRENT_TIMESTAMP WHERE id = ?',
        [hardware_id, license.id]
      );
      
      console.log(`Licencia ${license_key} vinculada y activada en PC ID: ${hardware_id}`);
      return res.json({
        success: true,
        message: '¡Licencia activada con éxito en esta PC!'
      });
    }

    // 4. Validación de PC bloqueado (Control de Hardware ID)
    if (license.hardware_id === hardware_id) {
      return res.json({
        success: true,
        message: 'Licencia validada correctamente. Acceso concedido.'
      });
    } else {
      console.warn(`Uso no autorizado: Licencia ${license_key} ingresada en PC ${hardware_id} (Registrada originalmente en PC ${license.hardware_id})`);
      return res.json({
        success: false,
        error: 'Esta clave de licencia ya está asociada a otra computadora. Válido para 1 sola PC.'
      });
    }

  } catch (error) {
    console.error('Error al validar licencia:', error);
    res.status(500).json({
      success: false,
      error: 'Error interno de validación en el servidor'
    });
  }
});

// Inicializar base de datos y arrancar el servidor
initializeDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`Servidor de licenciamiento ejecutándose en http://localhost:${PORT}`);
  });
});
