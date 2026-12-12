/** The guide works without a provider. Only custom questions go to /api/chat. */
(function () {
    'use strict';

    const widget = document.getElementById('fuseChat');
    if (!widget) return;

    const launcher = document.getElementById('chatToggle');
    const panel = document.getElementById('chatWindow');
    const log = document.getElementById('chatMessages');
    const form = document.getElementById('chatForm');
    const input = document.getElementById('chatInput');
    const send = form.querySelector('button[type="submit"]');
    const status = panel.querySelector('.chat-header-status');
    const close = document.getElementById('chatClose');

    const questions = [
        [
            'What is FUSE?',
            'Sergio Peschiera is exploring a way to add creatine monohydrate to your usual coffee. FUSE is still a research project.',
        ],
        [
            'Why coffee?',
            'For many people, brewing coffee is already a daily habit. Could creatine fit into that routine without an extra drink or shaker?',
        ],
        [
            'Will it change the taste?',
            'That’s one of the open questions. We want to compare the flavour and texture of the same coffee with and without the prototype.',
        ],
        [
            'What happens in the lab?',
            'The Research Lab simulates experiments and helps identify what to test next. Taste, mixing and stability still need testing in real cups.',
        ],
        [
            'When can I try it?',
            'There’s no release date or price yet. You can follow the research as the idea develops.',
        ],
    ];

    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = text;
        return node;
    }

    function button(className, text, onClick) {
        const node = element('button', className, text);
        node.type = 'button';
        node.addEventListener('click', onClick);
        return node;
    }

    // Keep static answers separate from the live region and from model history.
    const guide = element('div', 'chat-guide');
    guide.append(element('h2', 'chat-guide-title', 'Curious about FUSE?'));
    for (const [question, answer] of questions) {
        const item = document.createElement('details');
        item.name = 'fuse-questions';
        item.append(
            element('summary', 'chat-question', question),
            element('p', 'chat-answer', answer)
        );
        guide.append(item);
    }
    const lab = element('a', 'chat-link', 'Visit the Research Lab');
    lab.href = '/research-lab';
    guide.append(lab);
    const updates = button('chat-link', 'Get research updates', () => {
        closeChat();
        window.openWaitlist();
    });
    if (typeof window.openWaitlist === 'function') guide.append(updates);

    const thread = element('div', 'chat-thread');
    thread.tabIndex = 0;
    thread.setAttribute('aria-label', 'Research guide and chat history');
    thread.setAttribute('role', 'region');
    thread.setAttribute('data-lenis-prevent', '');
    log.before(thread);
    thread.append(guide, log);
    const jump = button('chat-jump', 'New reply ↓', () => {
        thread.scrollTop = thread.scrollHeight;
        thread.focus({ preventScroll: true });
    });
    jump.hidden = true;
    thread.after(jump);
    const clear = button('chat-clear', 'Clear chat', clearHistory);
    clear.hidden = true;
    close.before(clear);

    const notice = element('div', 'chat-notice');
    const note = element('span', 'chat-note');
    note.setAttribute('role', 'status');
    const retry = button('chat-refresh', 'Check again', checkHealth);
    notice.append(note, retry);
    form.before(notice);
    const counter = element('span', 'chat-char-count');
    form.append(counter);
    input.placeholder = 'Ask about FUSE…';
    input.enterKeyHint = 'send';
    launcher.setAttribute('aria-haspopup', 'dialog');

    let history = [];
    let ended = false;
    let pending = null;
    let healthRequest = null;
    let available = null;

    function renderAvailability() {
        form.hidden = ended || !available;
        retry.hidden = ended || available !== false;
        status.textContent = 'Research guide';
        if (ended) {
            note.textContent = 'This chat session has ended.';
        } else if (available === null) {
            note.textContent = 'Checking AI chat availability…';
        } else if (available) {
            status.textContent = 'Research guide & AI chat';
            note.textContent = 'AI can make mistakes. Keep personal details private.';
        } else {
            note.textContent = 'AI chat is unavailable. Explore the guide above.';
        }
        updateInput();
    }

    async function checkHealth() {
        if (ended || pending || healthRequest) return;
        const request = new AbortController();
        healthRequest = request;
        const timeout = setTimeout(() => request.abort(), 5000);
        retry.disabled = true;
        retry.textContent = 'Checking…';
        try {
            const response = await fetch('/api/health', { signal: request.signal });
            if (!response.ok) throw new Error('Health check unavailable');
            const data = await response.json();
            if (healthRequest !== request) return;
            // An unrelated storage issue can also mark the service degraded.
            available = data.chat?.configured === true;
        } catch {
            if (healthRequest !== request) return;
            available = false;
        } finally {
            clearTimeout(timeout);
            if (healthRequest === request) {
                healthRequest = null;
                retry.disabled = false;
                retry.textContent = 'Check again';
                renderAvailability();
            }
        }
    }

    function openChat() {
        if (panel.open) return;
        panel.showModal();
        widget.classList.add('open');
        launcher.setAttribute('aria-expanded', 'true');
        syncViewport();
        updateInput();
        if (!log.childElementCount) guide.querySelector('summary').focus({ preventScroll: true });
        else if (!form.hidden) input.focus({ preventScroll: true });
        checkHealth();
    }

    function closeChat() {
        if (panel.open) panel.close();
    }

    function toggleChat() {
        if (panel.open) closeChat();
        else openChat();
    }

    function syncViewport() {
        if (!panel.open || !window.visualViewport) return;
        const { height, offsetTop } = window.visualViewport;
        panel.style.setProperty('--chat-height', height + 'px');
        panel.style.setProperty(
            '--chat-bottom',
            Math.max(0, window.innerHeight - height - offsetTop) + 'px'
        );
    }

    function atEnd() {
        return thread.scrollHeight - thread.scrollTop - thread.clientHeight < 48;
    }

    function updateInput() {
        if (panel.open && !form.hidden) {
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 100) + 'px';
        }
        send.disabled = ended || !!pending || !input.value.trim();
        counter.hidden = input.value.length < input.maxLength * 0.8;
        counter.textContent = input.value.length + ' / ' + input.maxLength;
    }

    function addMessage(text, role) {
        const message = element('div', 'chat-message chat-message-' + role, text);
        message.setAttribute('role', 'group');
        message.setAttribute('aria-label', role === 'user' ? 'You' : 'FUSE Agent');
        log.append(message);
        return message;
    }

    function clearHistory() {
        pending?.abort();
        pending = null;
        history = [];
        log.replaceChildren();
        clear.hidden = true;
        jump.hidden = true;
        input.value = '';
        updateInput();
        thread.scrollTop = 0;
        guide.querySelector('summary').focus({ preventScroll: true });
    }

    async function submit(event) {
        event.preventDefault();
        const question = input.value.trim();
        if (pending || ended || !available || !question) return;
        healthRequest?.abort();
        healthRequest = null;
        const request = new AbortController();
        pending = request;
        input.value = '';
        input.focus({ preventScroll: true });
        updateInput();
        clear.hidden = false;
        const userMessage = addMessage(question, 'user');
        const typing = addMessage('Thinking…', 'typing');
        thread.scrollTop = thread.scrollHeight;
        jump.hidden = true;
        const timeout = setTimeout(() => request.abort(), 20000);
        let errorText = 'No reply came through. Try sending again or browse the guide above.';
        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: [{ role: 'user', content: question }],
                    conversationHistory: history,
                }),
                signal: request.signal,
            });
            if (response.status === 429)
                errorText = 'Chat is busy. Wait a moment before sending again.';
            if (response.status === 400)
                errorText = 'Please rephrase your question and send it again.';
            if (!response.ok) throw new Error('Chat request failed');
            const data = await response.json();
            if (pending !== request) return;
            if (typeof data.message !== 'string' || !data.message.trim())
                throw new Error('Missing reply');
            const follow = atEnd();
            typing.remove();
            addMessage(data.message, 'assistant');
            if (data.sessionTerminated) {
                ended = true;
                history = [];
                input.value = '';
                renderAvailability();
            } else {
                history = [
                    ...history,
                    { role: 'user', content: question },
                    { role: 'assistant', content: data.message },
                ].slice(-10);
            }
            if (follow) thread.scrollTop = thread.scrollHeight;
            else jump.hidden = false;
        } catch {
            if (pending !== request) return;
            typing.remove();
            if (!input.value) {
                input.value = question;
                userMessage.remove();
            }
            addMessage(errorText, 'error');
            thread.scrollTop = thread.scrollHeight;
        } finally {
            clearTimeout(timeout);
            if (pending === request) {
                pending = null;
                updateInput();
            }
        }
    }

    launcher.addEventListener('click', toggleChat);
    close.addEventListener('click', closeChat);
    panel.addEventListener('close', () => {
        widget.classList.remove('open');
        launcher.setAttribute('aria-expanded', 'false');
    });
    panel.addEventListener('click', event => {
        if (event.target !== panel) return;
        const rect = panel.getBoundingClientRect();
        if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        )
            closeChat();
    });
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    thread.addEventListener('scroll', () => {
        if (atEnd()) jump.hidden = true;
    });
    form.addEventListener('submit', submit);
    input.addEventListener('input', updateInput);
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    renderAvailability();
    window.FUSEChat = {
        open: openChat,
        close: closeChat,
        toggle: toggleChat,
        isOpen: () => panel.open,
        clearHistory,
        checkHealth,
    };
})();
