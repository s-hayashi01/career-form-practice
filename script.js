const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbyJXVmzjjViO2GhmGAwnGNgmAtrR3meGzrsGE2LQr6crhdwwDwoX8we9PqED5FwJyeH/exec";
const REQUEST_TIMEOUT_MS = 15000;
const THANKS_PAGE_URL = "thanks.html";

const questions = [
  {
    key: "employment",
    label: "現在の就業状況",
    type: "choice",
    prompt: "まずは現在の就業状況を教えてください。",
    options: ["在職中", "離職中", "学生", "その他"]
  },
  {
    key: "experience",
    label: "IT業界の経験有無",
    type: "choice",
    prompt: "IT業界のご経験はどれくらいありますか？",
    options: ["未経験", "少しある", "1年以上ある"]
  },
  {
    key: "location",
    label: "希望勤務地",
    type: "choice",
    prompt: "働きたい勤務地の希望を選んでください。",
    options: ["東京", "神奈川", "千葉", "埼玉", "こだわらない"]
  },
  {
    key: "qualification",
    label: "保有資格",
    type: "choice",
    prompt: "現在お持ちの資格を教えてください。",
    options: ["なし", "ITパスポート", "基本情報技術者", "その他"]
  },
  {
    key: "education",
    label: "最終学歴",
    type: "choice",
    prompt: "最終学歴を選択してください。",
    options: ["高校卒", "専門卒", "短大卒", "大学卒", "大学院卒"]
  },
  {
    key: "name",
    label: "氏名",
    type: "text",
    prompt: "お名前を入力してください。",
    placeholder: "例: 山田 花子"
  },
  {
    key: "email",
    label: "メールアドレス",
    type: "text",
    prompt: "ご連絡先のメールアドレスを入力してください。",
    placeholder: "example@email.com",
    inputMode: "email"
  },
  {
    key: "phone",
    label: "電話番号",
    type: "text",
    prompt: "電話番号を入力してください。",
    placeholder: "例: 090-1234-5678",
    inputMode: "tel"
  }
];

const state = {
  currentIndex: 0,
  answers: {},
  locked: false,
  sending: false,
  submitted: false
};

const chatLog = document.getElementById("chatLog");
const choiceGrid = document.getElementById("choiceGrid");
const inputForm = document.getElementById("inputForm");
const textAnswer = document.getElementById("textAnswer");
const sendButton = document.getElementById("sendButton");

const validators = {
  name: (value) => value.trim().length > 0,
  email: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()),
  phone: (value) => /^[0-9-]+$/.test(value.trim())
};

const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

const FIELD_LABELS = {
  employment: "現在の就業状況",
  experience: "IT業界の経験有無",
  location: "希望勤務地",
  qualification: "保有資格",
  education: "最終学歴",
  name: "氏名",
  email: "メールアドレス",
  phone: "電話番号"
};

const scrollToBottom = () => {
  chatLog.scrollTop = chatLog.scrollHeight;
};

const resetComposer = () => {
  choiceGrid.innerHTML = "";
  choiceGrid.hidden = true;
  inputForm.hidden = true;
  textAnswer.value = "";
  textAnswer.placeholder = "";
  textAnswer.inputMode = "text";
  textAnswer.type = "text";
};

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const isGasUrlConfigured = () => {
  if (!GAS_WEB_APP_URL || GAS_WEB_APP_URL.includes("YOUR_DEPLOYMENT_ID")) {
    return false;
  }

  try {
    const parsed = new URL(GAS_WEB_APP_URL);
    return /^https?:$/.test(parsed.protocol);
  } catch {
    return false;
  }
};

const addMessage = (role, content, extraClass = "") => {
  const row = document.createElement("div");
  row.className = `message-row ${role}`;

  if (role === "assistant") {
    const avatar = document.createElement("img");
    avatar.className = "message-avatar";
    avatar.src = "advisor.jpeg";
    avatar.alt = "女性アドバイザー";
    row.appendChild(avatar);
  }

  const bubble = document.createElement("div");
  bubble.className = `message-bubble ${extraClass}`.trim();
  bubble.innerHTML = content;

  row.appendChild(bubble);
  chatLog.appendChild(row);
  scrollToBottom();
};

const buildPayload = () => ({
  submittedAt: new Date().toISOString(),
  employmentStatus: state.answers.employment || "",
  itExperience: state.answers.experience || "",
  preferredLocation: state.answers.location || "",
  qualification: state.answers.qualification || "",
  education: state.answers.education || "",
  name: state.answers.name || "",
  email: state.answers.email || "",
  phone: state.answers.phone || ""
});

const updateSendState = (status, message = "") => {
  const statusNode = document.getElementById("sendStatus");
  const actionButton = document.getElementById("finalSendButton");

  if (statusNode) {
    statusNode.textContent = message;
    statusNode.dataset.status = status;
  }

  if (actionButton) {
    actionButton.disabled = status === "sending" || status === "success";
    actionButton.textContent =
      status === "sending"
        ? "送信中..."
        : status === "success"
          ? "送信済み"
          : "内容を送信する";
  }
};

const createSubmitError = (type, userMessage, detail = {}) => {
  const error = new Error(userMessage);
  error.type = type;
  error.detail = detail;
  return error;
};

const postToGas = async (payload) => {
  if (!isGasUrlConfigured()) {
    throw createSubmitError("config", "送信先URLが未設定、または不正です。設定をご確認ください。", {
      url: GAS_WEB_APP_URL
    });
  }

  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(GAS_WEB_APP_URL, {
  method: "POST",
  body: JSON.stringify(payload),
  signal: controller.signal
});

    const raw = await response.text();
    let result = {};
    let parseError = null;

    try {
      result = raw ? JSON.parse(raw) : {};
    } catch (error) {
      parseError = error;
      result = { raw };
    }

    if (!response.ok) {
      throw createSubmitError("http", `送信先でHTTPエラーが発生しました (${response.status})。`, {
        status: response.status,
        statusText: response.statusText,
        raw,
        json: result
      });
    }

    if (result.ok === false) {
      throw createSubmitError("application", result.message || "送信先アプリでエラーが発生しました。", {
        raw,
        json: result
      });
    }

    if (raw && parseError) {
      console.error("GAS response JSON parse failed", {
        error: parseError,
        raw
      });
    }

    return {
      ok: true,
      raw,
      json: result
    };
  } catch (error) {
    if (error.name === "AbortError") {
      throw createSubmitError("timeout", "送信がタイムアウトしました。時間をおいて再度お試しください。", {
        timeoutMs: REQUEST_TIMEOUT_MS
      });
    }

    if (error.type) {
      throw error;
    }

    throw createSubmitError("network", "通信に失敗しました。ネットワーク状態と公開設定をご確認ください。", {
      originalError: error,
      url: GAS_WEB_APP_URL
    });
  } finally {
    window.clearTimeout(timerId);
  }
};

const renderChoices = (question) => {
  resetComposer();
  question.options.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice-button";
    button.textContent = option;
    button.addEventListener("click", () => handleAnswer(option));
    choiceGrid.appendChild(button);
  });
  choiceGrid.hidden = false;
};

const renderInput = (question) => {
  resetComposer();
  textAnswer.placeholder = question.placeholder || "入力してください";
  textAnswer.inputMode = question.inputMode || "text";
  textAnswer.type = question.key === "email" ? "email" : "text";
  inputForm.hidden = false;
  textAnswer.focus();
};

const renderComposer = () => {
  resetComposer();

  if (state.currentIndex >= questions.length || state.locked) {
    return;
  }

  const question = questions[state.currentIndex];
  if (question.type === "choice") {
    renderChoices(question);
  } else {
    renderInput(question);
  }
};

const showQuestion = async () => {
  if (state.currentIndex >= questions.length) {
    await wait(300);
    showSummary();
    return;
  }

  const question = questions[state.currentIndex];
  addMessage("assistant", `<p class="meta-tag">${state.currentIndex + 1} / ${questions.length}</p><p>${question.prompt}</p>`);
  renderComposer();
};

const validateAnswer = (question, value) => {
  if (question.type === "choice") {
    return true;
  }

  if (question.key in validators) {
    return validators[question.key](value);
  }

  return value.trim().length > 0;
};

const getErrorMessage = (key) => {
  if (key === "name") return "氏名を入力してください。";
  if (key === "email") return "メールアドレスの形式を確認してください。";
  if (key === "phone") return "電話番号は数字とハイフンのみで入力してください。";
  return "入力内容を確認してください。";
};

const handleAnswer = async (value) => {
  if (state.locked) return;

  const question = questions[state.currentIndex];
  if (!validateAnswer(question, value)) {
    addMessage("assistant", `<p>${getErrorMessage(question.key)}</p>`, "is-error");
    if (question.type === "text") {
      textAnswer.focus();
    }
    return;
  }

  state.locked = true;
  state.answers[question.key] = value.trim();
  addMessage("user", `<p>${value.trim()}</p>`);
  resetComposer();

  state.currentIndex += 1;
  await wait(420);
  state.locked = false;
  showQuestion();
};

const showSummary = () => {
  const summaryTitle = "ご回答ありがとうございました。内容を確認します。";
  addMessage("assistant", `<p>${summaryTitle}</p>`);

  const summaryHtml = questions
    .map((question) => {
      const answer = state.answers[question.key] || "未入力";
      return `<div class="summary-item"><dt>${question.label}</dt><dd>${answer}</dd></div>`;
    })
    .join("");

  addMessage(
    "assistant",
    `<div class="summary-card">
      <p class="meta-tag">入力内容一覧</p>
      <dl>${summaryHtml}</dl>
      <div class="summary-actions">
        <button type="button" class="summary-submit" id="finalSendButton">内容を送信する</button>
        <p class="send-status" id="sendStatus" data-status="idle">送信内容を確認して送信してください。</p>
      </div>
    </div>`,
    "is-summary"
  );

  const finalSendButton = document.getElementById("finalSendButton");
  if (finalSendButton) {
    finalSendButton.addEventListener("click", handleSubmit);
  }
};

const handleSubmit = async () => {
  if (state.sending || state.submitted) {
    return;
  }

  state.sending = true;
  updateSendState("sending", "送信しています。しばらくお待ちください。");

  try {
    const payload = buildPayload();
    const response = await postToGas(payload);
    console.info("GAS submit success", {
      url: GAS_WEB_APP_URL,
      payload,
      response
    });
    state.submitted = true;
    updateSendState("success", "送信が完了しました。担当よりご連絡いたします。");
    addMessage("assistant", "<p>送信ありがとうございました。担当よりご連絡いたします。</p>");
    window.setTimeout(() => {
      window.location.href = THANKS_PAGE_URL;
    }, 700);
  } catch (error) {
    console.error("GAS submit failed", {
      type: error.type || "unknown",
      message: error.message,
      detail: error.detail || null,
      url: GAS_WEB_APP_URL
    });

    const message = error.message || "送信に失敗しました。";
    updateSendState("error", message);
    addMessage("assistant", `<p>${escapeHtml(message)}</p>`, "is-error");
  } finally {
    state.sending = false;
  }
};

inputForm.addEventListener("submit", (event) => {
  event.preventDefault();
  handleAnswer(textAnswer.value);
});

showQuestion();
