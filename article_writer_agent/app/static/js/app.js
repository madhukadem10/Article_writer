/**
 * app.js: JS code for the adk-streaming sample app.
 */

/**
 * WebSocket handling
 */

// Global variables
const sessionId = Math.random().toString().substring(10);
const ws_url = "ws://" + window.location.host + "/ws/" + sessionId;
let websocket = null;
let is_audio = false;
let currentMessageId = null; // Track the current message ID during a conversation turn

// Get DOM elements
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("message");
const messagesDiv = document.getElementById("messages");
const statusDot = document.getElementById("status-dot");
const connectionStatus = document.getElementById("connection-status");
const typingIndicator = document.getElementById("typing-indicator");
const startAudioButton = document.getElementById("startAudioButton");
const stopAudioButton = document.getElementById("stopAudioButton");
const recordingContainer = document.getElementById("recording-container");

// WebSocket handlers
function connectWebsocket() {
  // Connect websocket
  const wsUrl = ws_url + "?is_audio=" + is_audio;
  websocket = new WebSocket(wsUrl);

  // Handle connection open
  websocket.onopen = function () {
    // Connection opened messages
    console.log("WebSocket connection opened.");
    connectionStatus.textContent = "Connected";
    statusDot.classList.add("connected");

    // Enable the Send button
    document.getElementById("sendButton").disabled = false;
    addSubmitHandler();
  };

  // Handle incoming messages
  websocket.onmessage = function (event) {
    // Parse the incoming message
    const message_from_server = JSON.parse(event.data);
    console.log("[AGENT TO CLIENT] ", message_from_server);

    // Show typing indicator for first message in a response sequence,
    // but not for turn_complete messages
    if (
      !message_from_server.turn_complete &&
      (message_from_server.mime_type === "text/plain" ||
        message_from_server.mime_type === "audio/pcm")
    ) {
      typingIndicator.classList.add("visible");
    }

    // Check if the turn is complete
    if (
      message_from_server.turn_complete &&
      message_from_server.turn_complete === true
    ) {
      // Reset currentMessageId to ensure the next message gets a new element
      currentMessageId = null;
      typingIndicator.classList.remove("visible");
      return;
    }

    // If it's audio, play it
    if (message_from_server.mime_type === "audio/pcm" && audioPlayerNode) {
      audioPlayerNode.port.postMessage(base64ToArray(message_from_server.data));

      // If we have an existing message element for this turn, add audio icon if needed
      // This part might need re-evaluation if audio messages also need separate bubbling.
      // For now, focusing on text.
      if (currentMessageId) {
        const messageElem = document.getElementById(currentMessageId);
        if (
          messageElem &&
          !messageElem.querySelector(".audio-icon") &&
          is_audio
        ) {
          const audioIcon = document.createElement("span");
          audioIcon.className = "audio-icon";
          messageElem.prepend(audioIcon);
        }
      }
    }

    // Handle text messages
    if (message_from_server.mime_type === "text/plain") {
      // Hide typing indicator
      typingIndicator.classList.remove("visible");

      const role = message_from_server.role || "model";
      let messageText = message_from_server.data;

      // ALWAYS create a new message element for agent messages to ensure separate bubbles.
      // The currentMessageId logic was causing messages to be appended.
      // We will create a new message element for each distinct message from the agent.
      
      const messageId = Math.random().toString(36).substring(7);
      const messageElem = document.createElement("div");
      messageElem.id = messageId;
      messageElem.classList.add("message-block"); 

      // Set class based on role
      messageElem.className += role === "user" ? " user-message" : " agent-message";
      
      // Add audio icon for model messages if audio is enabled
      // This icon logic might need to be inside appendMessageContent or handled differently
      // if it's per message bubble.
      if (is_audio && role === "model") {
        // This part is tricky if we want the icon on every bubble.
        // appendMessageContent might be a better place if it's aware of the audio state.
        // For now, let's assume appendMessageContent handles content display.
      }
      
      appendMessageContent(messageElem, messageText, role, is_audio && role === "model");

      messagesDiv.appendChild(messageElem);

      // If we were to implement streaming of a single message, currentMessageId would be managed here.
      // For distinct messages, we don't need to set currentMessageId for the *next* append.
      // If the agent sends multiple packets for *one conceptual message*, that's different.
      // But if they are distinct updates like "Working on it", "Found X", "Here's Y",
      // then each should be new.
      // For now, by not having the `if (currentMessageId && role === "model")` block
      // that appends, we ensure new elements.

      messagesDiv.scrollTop = messagesDiv.scrollHeight;
    }
  };

  // Handle connection close
  websocket.onclose = function () {
    console.log("WebSocket connection closed.");
    document.getElementById("sendButton").disabled = true;
    connectionStatus.textContent = "Disconnected. Reconnecting...";
    statusDot.classList.remove("connected");
    typingIndicator.classList.remove("visible");
    setTimeout(function () {
      console.log("Reconnecting...");
      connectWebsocket();
    }, 5000);
  };

  websocket.onerror = function (e) {
    console.log("WebSocket error: ", e);
    connectionStatus.textContent = "Connection error";
    statusDot.classList.remove("connected");
    typingIndicator.classList.remove("visible");
  };
}
connectWebsocket();

// Add submit handler to the form
function addSubmitHandler() {
  messageForm.onsubmit = function (e) {
    e.preventDefault();
    const message = messageInput.value;
    if (message) {
      const messageElem = document.createElement("div"); // Changed from p to div
      messageElem.classList.add("message-block", "user-message");
      appendMessageContent(messageElem, message, "user");
      messagesDiv.appendChild(messageElem);
      messageInput.value = "";

      // Show typing indicator after sending message
      typingIndicator.classList.add("visible");

      sendMessage({
        mime_type: "text/plain",
        data: message,
        role: "user",
      });
      console.log("[CLIENT TO AGENT] " + message);
      // Scroll down to the bottom of the messagesDiv
      messagesDiv.scrollTop = messagesDiv.scrollHeight;
    }
    return false;
  };
}

// Send a message to the server as a JSON string
function sendMessage(message) {
  if (websocket && websocket.readyState == WebSocket.OPEN) {
    const messageJson = JSON.stringify(message);
    websocket.send(messageJson);
  }
}

// Decode Base64 data to Array
function base64ToArray(base64) {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// Helper function to append message content, handling code blocks, newlines, and bolding
function appendMessageContent(element, text, role, includeAudioIcon = false) {
  if (includeAudioIcon) {
    const audioIcon = document.createElement("span");
    audioIcon.className = "audio-icon";
    element.appendChild(audioIcon);
  }

  // 1. Replace **bold** with <strong>bold</strong>
  text = text.replace(/\\*\\*([\\s\\S]*?)\\*\\*/g, '<strong>$1</strong>');

  // 2. Handle code blocks first to preserve their newlines
  const codeBlockRegex = /```(\\w*)\\n([\\s\\S]*?)\\n```/g;
  let lastIndex = 0;
  let match;
  let currentSegment = '';

  while ((match = codeBlockRegex.exec(text)) !== null) {
    // Add text before the code block (with newline and bold processing)
    if (match.index > lastIndex) {
      currentSegment = text.substring(lastIndex, match.index);
      // Replace newlines with <br> for this segment
      currentSegment = currentSegment.replace(/\\n/g, '<br>');
      const span = document.createElement('span');
      span.innerHTML = currentSegment;
      element.appendChild(span);
    }
    // Add the code block
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    // const language = match[1]; // language can be used for syntax highlighting
    // if (language) {
    //   code.className = 'language-' + language;
    // }
    code.textContent = match[2]; // Keep original newlines within code blocks
    pre.appendChild(code);
    element.appendChild(pre);
    lastIndex = codeBlockRegex.lastIndex;
  }

  // Add any remaining text after the last code block (with newline and bold processing)
  if (lastIndex < text.length) {
    currentSegment = text.substring(lastIndex);
    // Replace newlines with <br> for this segment
    currentSegment = currentSegment.replace(/\\n/g, '<br>');
    const span = document.createElement('span');
    span.innerHTML = currentSegment;
    element.appendChild(span);
  }
}

/**
 * Audio handling
 */

let audioPlayerNode;
let audioPlayerContext;
let audioRecorderNode;
let audioRecorderContext;
let micStream;
let isRecording = false;

// Import the audio worklets
import { startAudioPlayerWorklet } from "./audio-player.js";
import { startAudioRecorderWorklet } from "./audio-recorder.js";

// Start audio
function startAudio() {
  // Start audio output
  startAudioPlayerWorklet().then(([node, ctx]) => {
    audioPlayerNode = node;
    audioPlayerContext = ctx;
  });
  // Start audio input
  startAudioRecorderWorklet(audioRecorderHandler).then(
    ([node, ctx, stream]) => {
      audioRecorderNode = node;
      audioRecorderContext = ctx;
      micStream = stream;
      isRecording = true;
    }
  );
}

// Stop audio recording
function stopAudio() {
  if (audioRecorderNode) {
    audioRecorderNode.disconnect();
    audioRecorderNode = null;
  }

  if (audioRecorderContext) {
    audioRecorderContext
      .close()
      .catch((err) => console.error("Error closing audio context:", err));
    audioRecorderContext = null;
  }

  if (micStream) {
    micStream.getTracks().forEach((track) => track.stop());
    micStream = null;
  }

  isRecording = false;
}

// Start the audio only when the user clicked the button
// (due to the gesture requirement for the Web Audio API)
startAudioButton.addEventListener("click", () => {
  startAudioButton.disabled = true;
  startAudioButton.textContent = "Voice Enabled";
  startAudioButton.style.display = "none";
  stopAudioButton.style.display = "inline-block";
  recordingContainer.style.display = "flex";
  startAudio();
  is_audio = true;

  // Add class to messages container to enable audio styling
  messagesDiv.classList.add("audio-enabled");

  connectWebsocket(); // reconnect with the audio mode
});

// Stop audio recording when stop button is clicked
stopAudioButton.addEventListener("click", () => {
  stopAudio();
  stopAudioButton.style.display = "none";
  startAudioButton.style.display = "inline-block";
  startAudioButton.disabled = false;
  startAudioButton.textContent = "Enable Voice";
  recordingContainer.style.display = "none";

  // Remove audio styling class
  messagesDiv.classList.remove("audio-enabled");

  // Reconnect without audio mode
  is_audio = false;

  // Only reconnect if the connection is still open
  if (websocket && websocket.readyState === WebSocket.OPEN) {
    websocket.close();
    // The onclose handler will trigger reconnection
  }
});

// Audio recorder handler
function audioRecorderHandler(pcmData) {
  // Only send data if we're still recording
  if (!isRecording) return;

  // Send the pcm data as base64
  sendMessage({
    mime_type: "audio/pcm",
    data: arrayBufferToBase64(pcmData),
  });

  // Log every few samples to avoid flooding the console
  if (Math.random() < 0.01) {
    // Only log ~1% of audio chunks
    console.log("[CLIENT TO AGENT] sent audio data");
  }
}

// Encode an array buffer with Base64
function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}
