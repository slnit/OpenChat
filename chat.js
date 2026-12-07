import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Reemplaza estos valores con los de tu proyecto en Supabase (Settings -> API)
const SUPABASE_URL = 'https://TU-PROYECTO.supabase.co';
const SUPABASE_ANON_KEY = 'TU_ANON_KEY_PUBLICA';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Referencias al DOM
const messagesArea = document.getElementById('messagesArea');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const usernameInput = document.getElementById('usernameInput');
const roomSelect = document.getElementById('roomSelect');
const sendBtn = document.getElementById('sendBtn');
const charCounter = document.getElementById('charCounter');
const errorBanner = document.getElementById('errorBanner');
const connectionDot = document.getElementById('connectionDot');

let currentRoom = 'general';
let activeChannel = null;
let renderedIds = new Set();
let lastSentAt = 0;

// Inicializar apodo guardado o generar uno aleatorio
const savedUser = localStorage.getItem('chat_username');
usernameInput.value = savedUser || `User_${Math.floor(1000 + Math.random() * 9000)}`;

usernameInput.addEventListener('input', () => {
  localStorage.setItem('chat_username', usernameInput.value.trim());
});

messageInput.addEventListener('input', () => {
  charCounter.textContent = `${messageInput.value.length}/500`;
});

roomSelect.addEventListener('change', async () => {
  currentRoom = roomSelect.value;
  await initRoom(currentRoom);
});

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.style.display = 'block';
  setTimeout(() => {
    errorBanner.style.display = 'none';
  }, 4000);
}

function formatTime(isoString) {
  return new Date(isoString).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderMessage(msg, shouldScroll = true) {
  if (renderedIds.has(msg.id)) return;
  renderedIds.add(msg.id);

  const emptyState = messagesArea.querySelector('.empty-state');
  if (emptyState) emptyState.remove();

  const card = document.createElement('div');
  const isOwn = msg.username.toLowerCase() === usernameInput.value.trim().toLowerCase();
  card.className = isOwn ? 'message-card own' : 'message-card';

  const meta = document.createElement('div');
  meta.className = 'message-meta';

  const userSpan = document.createElement('span');
  userSpan.className = 'message-user';
  userSpan.textContent = msg.username;

  const timeSpan = document.createElement('span');
  timeSpan.className = 'message-time';
  timeSpan.textContent = formatTime(msg.created_at);

  meta.append(userSpan, timeSpan);

  const contentP = document.createElement('p');
  contentP.className = 'message-text';
  contentP.textContent = msg.content;

  card.append(meta, contentP);
  messagesArea.appendChild(card);

  if (shouldScroll) {
    messagesArea.scrollTop = messagesArea.scrollHeight;
  }
}

async function initRoom(room) {
  renderedIds.clear();
  messagesArea.innerHTML = '<p class="empty-state">Cargando mensajes...</p>';
  connectionDot.classList.remove('online');

  if (activeChannel) {
    await supabase.removeChannel(activeChannel);
    activeChannel = null;
  }

  // 1. Cargar últimos 50 mensajes de la sala
  const { data, error } = await supabase
    .from('messages')
    .select('id, room, username, content, created_at')
    .eq('room', room)
    .order('id', { ascending: false })
    .limit(50);

  if (error) {
    messagesArea.innerHTML = '<p class="empty-state">Error al conectar con la base de datos.</p>';
    showError('No se pudo cargar el historial. Revisa tu URL y Anon Key.');
    return;
  }

  messagesArea.innerHTML = '';
  if (!data || data.length === 0) {
    messagesArea.innerHTML = `<p class="empty-state">Aún no hay mensajes en #${room}. ¡Sé el primero en escribir!</p>`;
  } else {
    data.reverse().forEach((msg) => renderMessage(msg, false));
    messagesArea.scrollTop = messagesArea.scrollHeight;
  }

  // 2. Suscribirse a nuevos mensajes en tiempo real para esta sala
  activeChannel = supabase
    .channel(`room-${room}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `room=eq.${room}`,
      },
      (payload) => {
        renderMessage(payload.new, true);
      }
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        connectionDot.classList.add('online');
      } else {
        connectionDot.classList.remove('online');
      }
    });
}

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = usernameInput.value.trim();
  const content = messageInput.value.trim();

  if (username.length < 2 || username.length > 20) {
    showError('Tu apodo debe tener entre 2 y 20 caracteres.');
    usernameInput.focus();
    return;
  }

  if (!content || content.length > 500) {
    showError('El mensaje debe tener entre 1 y 500 caracteres.');
    return;
  }

  // Cooldown anti-spam de 1.5 segundos
  const now = Date.now();
  if (now - lastSentAt < 1500) {
    showError('Espera un segundo antes de enviar otro mensaje.');
    return;
  }

  sendBtn.disabled = true;
  const { data, error } = await supabase
    .from('messages')
    .insert([{ room: currentRoom, username, content }])
    .select('id, room, username, content, created_at')
    .single();
  sendBtn.disabled = false;

  if (error) {
    showError('No se pudo enviar el mensaje.');
    return;
  }

  lastSentAt = Date.now();
  if (data) renderMessage(data, true);

  messageInput.value = '';
  charCounter.textContent = '0/500';
  messageInput.focus();
});

// Arrancar en la sala por defecto
initRoom(currentRoom);
