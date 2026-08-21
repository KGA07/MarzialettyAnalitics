// ============================================
// GROQ CHAT - INTEGRACIÓN GLOBAL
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

    // Add user message
    addMessage(message, 'user');
    chatInput.value = '';

    // Show loading
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message bot-message';
    loadingDiv.innerHTML = '<p>Escribiendo...</p>';
    chatMessages.appendChild(loadingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: 'Eres un asistente experto en análisis empresarial especializado en ventas, costos y stock.' },
            { role: 'user', content: message }
          ],
          temperature: 0.7,
          max_tokens: 1024
        })
      });

      loadingDiv.remove();

      if (!response.ok) {
        throw new Error('Error en la API');
      }

      const data = await response.json();
      const reply = data.choices[0].message.content;
      addMessage(reply, 'bot');
    } catch (error) {
      loadingDiv.remove();
      addMessage('Lo siento, hubo un error. Por favor, inténtalo de nuevo.', 'bot');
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