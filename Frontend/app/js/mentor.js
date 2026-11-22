(function () {
  const S = ExamStore;
  S.mountSidebar("mentor");

  const form = document.getElementById("mentorForm");
  const input = document.getElementById("mentorInput");
  const messages = document.getElementById("mentorMessages");
  const status = document.getElementById("mentorStatus");
  const sendButton = document.getElementById("mentorSendButton");
  const newConversationButton = document.getElementById("newConversationButton");
  const welcomeMessage = document.getElementById("mentorWelcome");
  const maxHistoryMessages = 12;
  const maxHistoryCharacters = 12000;

  let userId = null;
  let conversation = [];
  let isReady = false;

  function addMessage(role, text) {
    const element = document.createElement("div");
    element.className = `mentor-message ${role === "user" ? "mentor-message-user" : "mentor-message-assistant"}`;
    if (role === "user") {
      element.textContent = text;
    } else {
      element.innerHTML = renderMarkdown(text);
    }
    messages.appendChild(element);
    return element;
  }

  function renderMarkdown(markdown) {
    const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
    const output = [];
    let paragraph = [];
    let listItems = [];
    let listType = "";

    function renderInline(value) {
      const placeholders = [];
      let html = S.escapeHTML(value).replace(/`([^`]+)`/g, (match, code) => {
        const token = `@@INLINECODE${placeholders.length}@@`;
        placeholders.push(`<code>${code}</code>`);
        return token;
      });
      html = html
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/__(.+?)__/g, "<strong>$1</strong>")
        .replace(/\*(.+?)\*/g, "<em>$1</em>");
      return html.replace(/@@INLINECODE(\d+)@@/g, (match, index) => placeholders[Number(index)] || "");
    }

    function flushParagraph() {
      if (!paragraph.length) return;
      output.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
      paragraph = [];
    }

    function flushList() {
      if (!listItems.length) return;
      const tag = listType === "ordered" ? "ol" : "ul";
      output.push(`<${tag}>${listItems.map((item) => `<li>${renderInline(item)}</li>`).join("")}</${tag}>`);
      listItems = [];
      listType = "";
    }

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const fence = line.match(/^\s*```([a-zA-Z0-9#+.-]*)\s*$/);
      if (fence) {
        flushParagraph();
        flushList();
        const code = [];
        for (index++; index < lines.length && !/^\s*```\s*$/.test(lines[index]); index++) {
          code.push(lines[index]);
        }
        const language = /^[a-zA-Z0-9#+.-]+$/.test(fence[1]) ? ` class="language-${fence[1]}"` : "";
        output.push(`<pre><code${language}>${S.escapeHTML(code.join("\n"))}</code></pre>`);
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        flushParagraph();
        flushList();
        const level = heading[1].length;
        output.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
        continue;
      }

      if (
        line.includes("|")
        && index + 1 < lines.length
        && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[index + 1])
        && lines[index + 1].includes("-")
      ) {
        flushParagraph();
        flushList();
        const cells = (row) => row.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
        const headers = cells(line);
        const rows = [];
        index += 2;
        while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
          rows.push(cells(lines[index]));
          index++;
        }
        index--;
        output.push(
          `<div class="mentor-table-wrap"><table><thead><tr>${headers.map((cell) => `<th>${renderInline(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) =>
            `<tr>${headers.map((_, cellIndex) => `<td>${renderInline(row[cellIndex] || "")}</td>`).join("")}</tr>`
          ).join("")}</tbody></table></div>`
        );
        continue;
      }

      const listMatch = line.match(/^\s*(?:([-*+])\s+|(\d+)\.\s+)(.+)$/);
      if (listMatch) {
        flushParagraph();
        const nextType = listMatch[2] ? "ordered" : "unordered";
        if (listType && listType !== nextType) flushList();
        listType = nextType;
        listItems.push(listMatch[3]);
        continue;
      }

      if (!line.trim()) {
        flushParagraph();
        flushList();
        continue;
      }

      flushList();
      paragraph.push(line);
    }

    flushParagraph();
    flushList();
    return output.join("");
  }

  function trimConversation() {
    while (
      conversation.length > maxHistoryMessages
      || conversation.reduce((total, item) => total + item.text.length, 0) > maxHistoryCharacters
    ) {
      conversation.splice(0, 2);
    }
  }

  function persistConversation() {
    if (!userId) return;
    try {
      sessionStorage.setItem(`examprepai-mentor-${userId}`, JSON.stringify(conversation));
    } catch (error) {
      console.warn("Could not save this mentor conversation in the browser session:", error);
    }
  }

  function renderConversation() {
    messages.replaceChildren();
    if (!conversation.length) {
      messages.appendChild(welcomeMessage);
      return;
    }
    conversation.forEach((turn) => addMessage(turn.role, turn.text));
    messages.scrollTop = messages.scrollHeight;
  }

  async function initializeConversation() {
    try {
      const response = await fetch("/api/users/me", { credentials: "same-origin" });
      if (!response.ok) throw new Error("Unable to verify your signed-in profile.");
      const result = await response.json();
      userId = result.data?.id;
      if (!userId) throw new Error("Your signed-in profile could not be identified.");

      const stored = sessionStorage.getItem(`examprepai-mentor-${userId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          conversation = parsed.filter((turn) =>
            turn
            && ["user", "model"].includes(turn.role)
            && typeof turn.text === "string"
          ).slice(-maxHistoryMessages);
          trimConversation();
        }
      }

      isReady = true;
      status.textContent = "READY TO ASK";
      renderConversation();
    } catch (error) {
      status.textContent = "PROFILE UNAVAILABLE";
      addMessage("model", error.message);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!isReady || !message) return;

    addMessage("user", message);
    const pending = addMessage("model", "Thinking…");
    pending.classList.add("mentor-message-pending");
    input.value = "";
    input.disabled = true;
    sendButton.disabled = true;
    newConversationButton.disabled = true;
    status.textContent = "THINKING";

    try {
      const response = await fetch("/api/ai/message", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history: conversation })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        status.textContent = result.code || "CONNECTION ERROR";
        throw new Error(result.message || "The mentor could not answer right now.");
      }

      pending.remove();
      conversation.push(
        { role: "user", text: message },
        { role: "model", text: result.data.answer }
      );
      trimConversation();
      persistConversation();
      addMessage("model", result.data.answer);
      status.textContent = result.data.mode === "rule-based" ? "RULE-BASED MODE" : "GEMINI CONNECTED";
    } catch (error) {
      pending.remove();
      if (status.textContent === "THINKING") status.textContent = "CONNECTION ERROR";
      addMessage("model", error.message);
    } finally {
      input.disabled = false;
      sendButton.disabled = false;
      newConversationButton.disabled = false;
      input.focus();
      messages.scrollTop = messages.scrollHeight;
    }
  });

  newConversationButton.addEventListener("click", () => {
    conversation = [];
    persistConversation();
    renderConversation();
    status.textContent = "READY TO ASK";
    input.focus();
  });

  initializeConversation();
})();
