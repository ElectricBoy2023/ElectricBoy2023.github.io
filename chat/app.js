(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const ids = ["nickname","hostMode","joinMode","hostSetup","joinSetup","createOffer","hostOfferBox","hostOffer","copyOffer","guestAnswer","connectGuest","remoteOffer","createAnswer","answerBox","localAnswer","copyAnswer","setupStatus","setupPanel","chatPanel","roomTitle","onlineCount","messages","emptyState","messageForm","messageInput","leaveChat","connectionLabel"];
  const els = Object.fromEntries(ids.map(id => [id, $(id)]));
  const ICE = [{ urls: "stun:stun.l.google.com:19302" }];
  const peers = new Map();
  let role = "host", activePeer = null, selfName = "Guest", history = [];
  const pending = new Map();

  function status(message, kind = "") { els.setupStatus.textContent = message; els.setupStatus.className = "status " + kind; }
  function safeName(value, fallback) { return (value || "").trim().replace(/[<>\u0000-\u001f]/g, "").slice(0, 24) || fallback; }
  function waitIce(pc) {
    if (pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise(resolve => {
      const timeout = setTimeout(resolve, 15000);
      const done = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timeout); pc.removeEventListener("icegatheringstatechange", done); resolve();
        }
      };
      pc.addEventListener("icegatheringstatechange", done);
    });
  }
  function encode(desc) { return btoa(unescape(encodeURIComponent(JSON.stringify(desc)))); }
  function decode(value) {
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob(value.trim()))));
      if (!data || !["offer", "answer"].includes(data.type) || typeof data.sdp !== "string") throw new Error();
      return data;
    } catch { throw new Error("That connection text is invalid or incomplete."); }
  }
  function setMode(next) {
    role = next;
    els.hostMode.classList.toggle("selected", next === "host");
    els.joinMode.classList.toggle("selected", next === "join");
    els.hostSetup.classList.toggle("hidden", next !== "host");
    els.joinSetup.classList.toggle("hidden", next !== "join");
    status("Ready when you are.");
  }
  els.hostMode.addEventListener("click", () => setMode("host"));
  els.joinMode.addEventListener("click", () => setMode("join"));

  function showChat() {
    els.chatPanel.classList.remove("hidden");
    els.setupPanel.classList.toggle("hidden", role !== "host");
    els.roomTitle.textContent = role === "host" ? "Your hosted room" : "Connected to host";
    els.messageInput.focus();
  }
  function addMessage(message, mine = false) {
    els.emptyState.classList.add("hidden");
    const item = document.createElement("article"); item.className = "message" + (mine ? " mine" : "");
    const meta = document.createElement("div"); meta.className = "message-meta";
    const name = document.createElement("strong"); name.textContent = message.name || "Guest";
    const time = document.createElement("time"); time.textContent = new Date(message.time || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const body = document.createElement("div"); body.className = "message-body"; body.textContent = message.text || "";
    meta.append(name, time); item.append(meta, body); els.messages.append(item); els.messages.scrollTop = els.messages.scrollHeight;
  }
  function sendPeer(pc, data) {
    if (pc?._channel?.readyState === "open") pc._channel.send(JSON.stringify(data));
  }
  function onlinePeers() { return [...peers.values()].filter(pc => pc._channel?.readyState === "open").length; }
  function updateCount() { els.onlineCount.textContent = String(role === "host" ? onlinePeers() + 1 : 2); }
  function hostBroadcast(data, except = null) {
    for (const pc of peers.values()) if (pc !== except) sendPeer(pc, data);
  }
  function hostReceive(data, pc) {
    if (data.type === "hello") {
      pc._guestName = safeName(data.name, "Guest");
      updateCount(); hostBroadcast({ type: "presence", count: onlinePeers() + 1 }); return;
    }
    if (data.type === "chat" && typeof data.text === "string") {
      const msg = { name: safeName(data.name, pc._guestName || "Guest"), text: data.text.slice(0, 2000), time: Date.now() };
      history.push(msg); if (history.length > 150) history.shift();
      addMessage(msg); hostBroadcast({ type: "chat", ...msg }, pc);
    }
  }
  function guestReceive(data) {
    if (data.type === "history" && Array.isArray(data.messages)) { data.messages.slice(-150).forEach(m => addMessage(m)); return; }
    if (data.type === "chat" && typeof data.text === "string") addMessage(data);
    if (data.type === "presence") els.onlineCount.textContent = String(data.count || 2);
  }
  function wireHostChannel(pc, channel) {
    pc._channel = channel;
    channel.onopen = () => {
      showChat(); updateCount();
      sendPeer(pc, { type: "history", messages: history });
      hostBroadcast({ type: "presence", count: onlinePeers() + 1 });
      status("A guest connected.", "good");
    };
    channel.onmessage = event => { try { hostReceive(JSON.parse(event.data), pc); } catch {} };
    channel.onclose = () => { updateCount(); hostBroadcast({ type: "presence", count: onlinePeers() + 1 }); };
  }
  function attachGuestPeer(pc) {
    pc.ondatachannel = event => {
      const channel = event.channel; pc._channel = channel;
      channel.onopen = () => {
        showChat(); sendPeer(pc, { type: "hello", name: selfName });
        status("Connected directly to the host.", "good");
      };
      channel.onmessage = event => { try { guestReceive(JSON.parse(event.data)); } catch {} };
      channel.onclose = () => status("Connection closed.");
    };
  }
  async function createHostOffer() {
    try {
      selfName = safeName(els.nickname.value, "Host");
      const id = crypto.randomUUID();
      const pc = new RTCPeerConnection({ iceServers: ICE });
      peers.set(id, pc); pending.set(id, pc);
      wireHostChannel(pc, pc.createDataChannel("winverse-chat"));
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      status("Gathering connection details…");
      await waitIce(pc);
      els.hostOffer.value = encode(pc.localDescription);
      els.hostOfferBox.classList.remove("hidden");
      status("Invite created. Send it to one guest.", "good");
    } catch (error) { status(error.message || "Couldn't create an invite.", "error"); }
  }
  async function connectGuest() {
    const id = [...pending.keys()].find(key => !pending.get(key)?._answerSet);
    if (!id) { status("Create a fresh invite offer for another guest first.", "error"); return; }
    try {
      const pc = pending.get(id), answer = decode(els.guestAnswer.value);
      if (answer.type !== "answer") throw new Error("This is not a guest answer.");
      await pc.setRemoteDescription(answer); pc._answerSet = true;
      status("Answer accepted. Waiting for the guest to connect…", "good");
      els.guestAnswer.value = "";
    } catch (error) { status(error.message || "Couldn't connect that guest.", "error"); }
  }
  async function createGuestAnswer() {
    try {
      selfName = safeName(els.nickname.value, "Guest");
      const offer = decode(els.remoteOffer.value);
      if (offer.type !== "offer") throw new Error("This is not a host offer.");
      if (activePeer) activePeer.close();
      const pc = new RTCPeerConnection({ iceServers: ICE }); activePeer = pc; attachGuestPeer(pc);
      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
      status("Gathering connection details…"); await waitIce(pc);
      els.localAnswer.value = encode(pc.localDescription);
      els.answerBox.classList.remove("hidden");
      status("Answer ready. Send it back to the host.", "good");
    } catch (error) { status(error.message || "Couldn't create an answer.", "error"); }
  }
  async function copyFrom(element) {
    try { await navigator.clipboard.writeText(element.value); status("Copied to clipboard.", "good"); }
    catch { element.focus(); element.select(); status("Text selected. Copy it manually."); }
  }
  function sendChat(text) {
    const message = { type: "chat", name: selfName, text: text.slice(0, 2000), time: Date.now() };
    if (role === "host") {
      history.push(message); if (history.length > 150) history.shift();
      addMessage(message, true); hostBroadcast(message);
    } else if (activePeer?._channel?.readyState === "open") { addMessage(message, true); sendPeer(activePeer, message); }
    else status("You are not connected to the host yet.", "error");
  }
  els.createOffer.addEventListener("click", createHostOffer);
  els.connectGuest.addEventListener("click", connectGuest);
  els.createAnswer.addEventListener("click", createGuestAnswer);
  els.copyOffer.addEventListener("click", () => copyFrom(els.hostOffer));
  els.copyAnswer.addEventListener("click", () => copyFrom(els.localAnswer));
  els.messageForm.addEventListener("submit", event => {
    event.preventDefault(); const text = els.messageInput.value.trim(); if (!text) return;
    sendChat(text); els.messageInput.value = "";
  });
  els.leaveChat.addEventListener("click", () => {
    for (const pc of peers.values()) pc.close(); peers.clear(); pending.clear();
    if (activePeer) activePeer.close(); activePeer = null; history = [];
    els.messages.querySelectorAll(".message").forEach(node => node.remove());
    els.emptyState.classList.remove("hidden"); els.chatPanel.classList.add("hidden");
    els.setupPanel.classList.remove("hidden"); els.hostOfferBox.classList.add("hidden");
    els.answerBox.classList.add("hidden"); els.guestAnswer.value = "";
    els.remoteOffer.value = ""; els.localAnswer.value = ""; els.hostOffer.value = "";
    updateCount(); status("You left the chat.");
  });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js").catch(() => {});
  els.nickname.value = localStorage.getItem("winverse-chat-name") || "";
  els.nickname.addEventListener("change", () => localStorage.setItem("winverse-chat-name", safeName(els.nickname.value, "Guest")));
})();