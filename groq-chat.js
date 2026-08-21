// ============================================
// GROQ CHAT - INTEGRACIÓN GLOBAL CON DATOS
// El asistente recibe un resumen de lo que el
// usuario tiene cargado (js/chat-contextos.js)
// y responde con números reales.
// ============================================

document.addEventListener('DOMContentLoaded', () => {
  const chatToggle = document.getElementById('chatToggle');
  const chatContainer = document.getElementById('chatContainer');
  const chatClose = document.getElementById('chatClose');
  const chatInput = document.getElementById('chatInput');
  const chatSend = document.getElementById('chatSend');
  const chatMessages = document.getElementById('chatMessages');

  if (!chatToggle) return;

  const API_URL = '/api/chat';
  const MODEL = 'openai/gpt-oss-120b';

  // Historial de la conversación (solo en memoria, por página)
  const historial = [];
  const MAX_HISTORIAL = 10;

  // --------------------------------------------
  // A1: PREGUNTAS SUGERIDAS SEGÚN LA PÁGINA
  // --------------------------------------------
  function preguntasSugeridas() {
    const ruta = location.pathname;
    if (ruta.includes('dashboard')) {
      return [
        '¿Cómo cerró el mes?',
        '¿Qué sucursal vende más?',
        '¿Qué productos hay que reponer?',
        '¿Cuál es mi mejor cliente?'
      ];
    }
    if (ruta.includes('ventas')) {
      return [
        '¿Cuál fue el mes más fuerte?',
        '¿Qué clasificación vende más?',
        '¿Quiénes son mis mejores clientes?',
        '¿Qué productos lideran la venta?'
      ];
    }
    if (ruta.includes('costos')) {
      return [
        '¿Qué productos tienen margen bajo?',
        '¿Dónde gano más dinero?',
        '¿Qué conviene empujar a la venta?'
      ];
    }
    if (ruta.includes('stock')) {
      return [
        '¿Qué depósito movió más?',
        '¿Hubo más entradas o salidas?',
        '¿Qué artículos rotan menos?'
      ];
    }
    return [
      '¿Qué puedo preguntarte?',
      '¿Cómo cargo mis archivos?'
    ];
  }

  function crearChips() {
    if (!chatMessages) return;
    const cont = document.createElement('div');
    cont.className = 'chat-chips';
    preguntasSugeridas().forEach(pregunta => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-chip';
      b.textContent = pregunta;
      b.addEventListener('click', () => {
        chatInput.value = pregunta;
        sendMessage();
      });
      cont.appendChild(b);
    });
    chatMessages.insertAdjacentElement('afterend', cont);
  }

  // --------------------------------------------
  // A2: EXPORTAR CONVERSACIÓN
  // --------------------------------------------
  function crearBotonExportar() {
    if (!chatContainer) return;
    const header = chatContainer.querySelector('.chat-header');
    if (!header || document.getElementById('chatExportar')) return;
    const btn = document.createElement('button');
    btn.id = 'chatExportar';
    btn.className = 'chat-export';
    btn.title = 'Descargar conversación';
    btn.setAttribute('aria-label', 'Descargar conversación');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>' +
      '<polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
    btn.addEventListener('click', exportarConversacion);
    header.insertBefore(btn, header.querySelector('.chat-close'));
  }

  function exportarConversacion() {
    const lineas = ['MARZIALETTY ANALITIC - Conversación con el asistente IA',
      'Página: ' + location.pathname,
      'Fecha: ' + new Date().toLocaleString('es-AR'),
      '========================================', ''];
    const mensajesDom = chatMessages.querySelectorAll('.message p');
    if (mensajesDom.length) {
      mensajesDom.forEach(p => {
        const esUsuario = p.closest('.user-message');
        lineas.push((esUsuario ? 'YO: ' : 'ASISTENTE: ') + p.textContent, '');
      });
    } else {
      historial.forEach(h => {
        lineas.push((h.role === 'user' ? 'YO: ' : 'ASISTENTE: ') + h.content, '');
      });
    }
    const blob = new Blob([lineas.join('\n')], { type: 'text/plain;charset=utf-8' });
    descargarBlob(blob, 'conversacion-marzialetty-' + new Date().toISOString().slice(0, 10) + '.txt');
  }

  crearChips();
  crearBotonExportar();


  const PROMPT_BASE =
    'Sos el analista de datos de Marzialetty Analitic, portal BI de una pinturería ' +
    'con sucursales Las Heras y Pico Truncado. Respondés en español rioplatense, breve y directo.\n' +
    'REGLAS:\n' +
    '1. Usá EXCLUSIVAMENTE los datos del CONTEXTO. Nunca inventes cifras ni pidas al usuario ' +
    'datos que ya están en el contexto: si están, usalos directamente.\n' +
    '2. Cifras con formato argentino (miles con punto, decimales con coma) y unidades ($, Lts, u).\n' +
    '3. Si el dato pedido no existe en el contexto, decilo en una línea y sugerí qué archivo cargar.\n' +
    '4. Si el modo es DATOS DE EJEMPLO, aclaralo una sola vez al inicio de tu respuesta.\n' +
    '5. Para comparaciones o rankings usá listas o tablas cortas. Máximo ~200 palabras salvo que pidan detalle.';

  function construirMensajes(pregunta) {
    const mensajes = [{ role: 'system', content: PROMPT_BASE }];
    let contexto = null;
    try {
      contexto = typeof window.obtenerContextoDatos === 'function'
        ? window.obtenerContextoDatos()
        : null;
    } catch (e) {
      console.warn('No se pudo generar el contexto de datos:', e);
    }
    if (contexto) {
      mensajes.push({
        role: 'system',
        content: 'CONTEXTO DE DATOS REALES cargados por el usuario:\n' + contexto
      });
    }
    for (const h of historial) mensajes.push(h);
    mensajes.push({ role: 'user', content: pregunta });
    return mensajes;
  }

  // Toggle chat
  chatToggle.addEventListener('click', () => {
    chatContainer.classList.toggle('active');
    if (chatContainer.classList.contains('active')) {
      chatInput.focus();
    }
  });

  // Close chat
  chatClose.addEventListener('click', () => {
    chatContainer.classList.remove('active');
  });

  // Send message
  async function sendMessage() {
    const message = chatInput.value.trim();
    if (!message) return;

    addMessage(message, 'user');
    chatInput.value = '';

    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message bot-message';
    loadingDiv.innerHTML = '<p>Analizando tus datos...</p>';
    chatMessages.appendChild(loadingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          messages: construirMensajes(message),
          temperature: 0.3,
          max_tokens: 1200
        })
      });

      loadingDiv.remove();

      if (!response.ok) {
        let detalle = '';
        try {
          const err = await response.json();
          detalle = err.message ? ' (' + err.message + ')' : '';
        } catch (e) { /* sin cuerpo */ }
        throw new Error('Error ' + response.status + detalle);
      }

      const data = await response.json();
      const reply = data.choices[0].message.content;
      historial.push({ role: 'user', content: message });
      historial.push({ role: 'assistant', content: reply });
      if (historial.length > MAX_HISTORIAL) historial.splice(0, historial.length - MAX_HISTORIAL);
      addMessage(reply, 'bot');
    } catch (error) {
      loadingDiv.remove();
      addMessage('No pude completar el análisis: ' + error.message, 'bot');
      console.error('Groq API Error:', error);
    }
  }

  function addMessage(text, sender) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${sender}-message`;
    const p = document.createElement('p');
    p.textContent = text; // textContent evita inyección de HTML desde la API o el usuario
    messageDiv.appendChild(p);
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  chatSend.addEventListener('click', sendMessage);
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
  });
});
