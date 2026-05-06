// ============================================
// EVA Dashboard — Client-Side JavaScript
// ============================================

// --- Toast Notification ---
function showToast(message, isError = false) {
    const existing = document.querySelector('.eva-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `eva-toast ${isError ? 'error' : ''}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(40px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// --- Device Status Polling ---
function initDeviceStatus() {
    const indicator = document.getElementById('status-indicator');
    const statusText = document.getElementById('status-text');
    const responseTime = document.getElementById('response-time');
    const lastCheck = document.getElementById('last-check');
    const statusDot = document.getElementById('nav-status-dot');

    if (!indicator) return;

    async function checkStatus() {
        indicator.className = 'status-indicator checking';
        indicator.textContent = '⟳';
        statusText.textContent = 'CHECKING...';

        try {
            const res = await fetch('/api/device-status');
            const data = await res.json();

            if (data.online) {
                indicator.className = 'status-indicator online';
                indicator.textContent = '⚡';
                statusText.textContent = 'BACKEND ONLINE';
                statusText.style.color = 'var(--green)';
                if (responseTime) responseTime.textContent = data.responseTime + 'ms';
                if (statusDot) statusDot.style.background = 'var(--green)';
            } else {
                indicator.className = 'status-indicator offline';
                indicator.textContent = '✕';
                statusText.textContent = 'BACKEND OFFLINE';
                statusText.style.color = 'var(--red)';
                if (responseTime) responseTime.textContent = '—';
                if (statusDot) statusDot.style.background = 'var(--red)';
            }

            if (lastCheck) {
                lastCheck.textContent = new Date().toLocaleTimeString();
            }
        } catch (e) {
            indicator.className = 'status-indicator offline';
            indicator.textContent = '✕';
            statusText.textContent = 'CONNECTION FAILED';
            statusText.style.color = 'var(--red)';
        }
    }

    checkStatus();
    setInterval(checkStatus, 5000);
}

// --- Home Page Status Check ---
function initHomeStatus() {
    const dot = document.getElementById('home-status-dot');
    const text = document.getElementById('home-status-text');
    if (!dot) return;

    async function check() {
        try {
            const res = await fetch('/api/device-status');
            const data = await res.json();
            if (data.online) {
                dot.style.background = 'var(--green)';
                dot.style.boxShadow = '0 0 8px var(--green)';
                text.textContent = 'SYSTEM ONLINE';
            } else {
                dot.style.background = 'var(--red)';
                dot.style.boxShadow = '0 0 8px var(--red)';
                text.textContent = 'BACKEND OFFLINE';
            }
        } catch (e) {
            dot.style.background = 'var(--red)';
            text.textContent = 'DISCONNECTED';
        }
    }

    check();
    setInterval(check, 8000);
}

// --- Personalisation Form ---
function initPersonalisation() {
    const form = document.getElementById('persona-form');
    if (!form) return;

    // Preset buttons
    const presetBtns = document.querySelectorAll('.preset-btn');
    const personaInput = document.getElementById('persona-input');

    presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            presetBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            personaInput.value = btn.dataset.persona;
        });
    });

    // Form submission
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = form.querySelector('button[type="submit"]');
        const origText = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="eva-spinner"></span> SAVING...';

        try {
            const res = await fetch('/personalisation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: document.getElementById('username-input').value,
                    persona: personaInput.value
                })
            });
            const data = await res.json();
            if (data.success) {
                showToast('✓ PERSONA SAVED — EVA updated');
            } else {
                showToast('SAVE FAILED', true);
            }
        } catch (e) {
            showToast('CONNECTION ERROR', true);
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = origText;
        }
    });
}

// --- Chat / Interaction Panel ---
function initChat() {
    const messagesEl = document.getElementById('chat-messages');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send');
    if (!messagesEl) return;

    // Auto-scroll to bottom
    function scrollToBottom() {
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }
    scrollToBottom();

    function addBubble(label, text, type, time) {
        const bubble = document.createElement('div');
        bubble.className = `chat-bubble ${type}`;

        const labelEl = document.createElement('span');
        labelEl.className = 'bubble-label';
        labelEl.textContent = label;
        bubble.appendChild(labelEl);

        const textEl = document.createElement('span');
        textEl.textContent = text;
        bubble.appendChild(textEl);

        if (time) {
            const timeEl = document.createElement('span');
            timeEl.className = 'bubble-time';
            timeEl.textContent = new Date(time).toLocaleTimeString();
            bubble.appendChild(timeEl);
        }

        messagesEl.appendChild(bubble);
        scrollToBottom();
    }

    // Send message
    async function sendMessage() {
        const msg = chatInput.value.trim();
        if (!msg) return;

        addBubble('YOU', msg, 'user', new Date().toISOString());
        chatInput.value = '';
        sendBtn.disabled = true;
        sendBtn.innerHTML = '<span class="eva-spinner"></span>';

        try {
            const res = await fetch('/interact/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: msg })
            });
            const data = await res.json();
            if (data.reply) {
                addBubble('EVA', data.reply, 'eva', data.timestamp);
            } else {
                addBubble('EVA', 'Error: ' + (data.error || 'Unknown'), 'eva', null);
            }
        } catch (e) {
            addBubble('EVA', 'Connection failed', 'eva', null);
        } finally {
            sendBtn.disabled = false;
            sendBtn.textContent = 'SEND';
        }
    }

    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') sendMessage();
    });

    // SSE Live Feed
    try {
        const evtSource = new EventSource('/interact/feed');
        evtSource.onmessage = (e) => {
            const data = JSON.parse(e.data);
            // Only add if it looks like it came from ESP32 (not from browser)
            addBubble('USER (DEVICE)', data.userText, 'user', data.timestamp);
            addBubble('EVA', data.evaReply, 'eva', data.timestamp);
        };
    } catch (e) {}
}

// --- History ---
function initHistory() {
    const clearBtn = document.getElementById('clear-history');
    if (!clearBtn) return;

    clearBtn.addEventListener('click', async () => {
        if (!confirm('Clear all conversation history?')) return;
        
        clearBtn.disabled = true;
        clearBtn.innerHTML = '<span class="eva-spinner"></span> CLEARING...';

        try {
            const res = await fetch('/history/clear', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                showToast('✓ HISTORY CLEARED');
                setTimeout(() => location.reload(), 800);
            }
        } catch (e) {
            showToast('CLEAR FAILED', true);
        } finally {
            clearBtn.disabled = false;
            clearBtn.textContent = '⚠ CLEAR ALL';
        }
    });
}

// --- Scroll Reveal (IntersectionObserver) ---
function initScrollReveal() {
    const reveals = document.querySelectorAll('.scroll-reveal');
    if (!reveals.length) return;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                observer.unobserve(entry.target);
            }
        });
    }, {
        threshold: 0.15,
        rootMargin: '0px 0px -40px 0px'
    });

    reveals.forEach(el => observer.observe(el));
}

// --- Page Load Router ---
document.addEventListener('DOMContentLoaded', () => {
    initHomeStatus();
    initDeviceStatus();
    initPersonalisation();
    initChat();
    initHistory();
    initScrollReveal();

    // Entrance animation for non-scroll-reveal cards (other pages)
    document.querySelectorAll('.eva-card:not(.scroll-reveal)').forEach((card, i) => {
        card.style.opacity = '0';
        card.style.transform = 'translateY(20px)';
        setTimeout(() => {
            card.style.transition = 'all 0.4s ease-out';
            card.style.opacity = '1';
            card.style.transform = 'translateY(0)';
        }, 100 + i * 80);
    });
});
