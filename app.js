const socket = io();
const $ = id => document.getElementById(id);
let roomCode = "";
let localStream = null;
let pc = null;
let isInitiator = false;
let pendingCandidates = [];

const config = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" }
    // For reliable calls across restrictive networks, add a TURN service here.
  ]
};

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, b => chars[b % chars.length]).join("");
}
function showHome(message = "") {
  $("welcome").classList.remove("hidden");
  $("call").classList.add("hidden");
  $("homeStatus").textContent = message;
}
function showCall() {
  $("welcome").classList.add("hidden");
  $("call").classList.remove("hidden");
  $("roomLabel").textContent = roomCode;
}
async function startRoom(code) {
  if (!code || code.length !== 6) {
    $("homeStatus").textContent = "Please enter a valid 6-character room code.";
    return;
  }
  $("homeStatus").textContent = "Requesting camera and microphone permission…";
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    $("localVideo").srcObject = localStream;
    $("localPlaceholder").classList.add("hidden");
  } catch (err) {
    $("homeStatus").textContent = "Camera/microphone permission is needed. Check browser permissions and use HTTPS.";
    return;
  }
  roomCode = code.toUpperCase();
  $("callStatus").textContent = "Joining room…";
  showCall();
  socket.emit("join-room", { roomCode });
}
function createPeer() {
  if (pc) return pc;
  pc = new RTCPeerConnection(config);
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  pc.ontrack = event => {
    $("remoteVideo").srcObject = event.streams[0];
    $("remotePlaceholder").classList.add("hidden");
    $("callStatus").textContent = "You're on a call.";
  };
  pc.onicecandidate = event => {
    if (event.candidate) socket.emit("ice-candidate", event.candidate);
  };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    const state = pc.connectionState;
    if (state === "connected") $("callStatus").textContent = "Connected — enjoy your conversation.";
    if (state === "failed") $("callStatus").textContent = "Connection failed. A TURN server may be required on this network.";
    if (state === "disconnected") $("callStatus").textContent = "Connection interrupted…";
  };
  return pc;
}
async function makeOffer() {
  const peer = createPeer();
  const offer = await peer.createOffer();
  await peer.setLocalDescription(offer);
  socket.emit("offer", offer);
}
socket.on("room-joined", async ({ isInitiator: first }) => {
  isInitiator = first;
  $("callStatus").textContent = first ? "Room created. Waiting for the other person…" : "Joined. Connecting…";
  if (!first) createPeer();
});
socket.on("peer-joined", async () => {
  $("callStatus").textContent = "The other person joined. Connecting…";
  if (isInitiator) await makeOffer();
});
socket.on("offer", async offer => {
  const peer = createPeer();
  await peer.setRemoteDescription(new RTCSessionDescription(offer));
  for (const candidate of pendingCandidates) await peer.addIceCandidate(candidate);
  pendingCandidates = [];
  const answer = await peer.createAnswer();
  await peer.setLocalDescription(answer);
  socket.emit("answer", answer);
});
socket.on("answer", async answer => {
  if (pc) {
    await pc.setRemoteDescription(new RTCSessionDescription(answer));
    for (const candidate of pendingCandidates) await pc.addIceCandidate(candidate);
    pendingCandidates = [];
  }
});
socket.on("ice-candidate", async candidate => {
  if (!pc || !pc.remoteDescription) pendingCandidates.push(new RTCIceCandidate(candidate));
  else await pc.addIceCandidate(new RTCIceCandidate(candidate));
});
socket.on("peer-left", () => {
  $("remoteVideo").srcObject = null;
  $("remotePlaceholder").classList.remove("hidden");
  $("callStatus").textContent = "The other person left the room.";
  if (pc) { pc.close(); pc = null; }
});
socket.on("room-error", message => {
  cleanup();
  showHome(message);
});

$("createBtn").addEventListener("click", () => startRoom(makeCode()));
$("joinBtn").addEventListener("click", () => startRoom($("roomInput").value.trim()));
$("roomInput").addEventListener("input", e => e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
$("copyBtn").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(roomCode); $("copyBtn").textContent = "Copied!"; }
  catch { $("copyBtn").textContent = roomCode; }
  setTimeout(() => $("copyBtn").textContent = "Copy", 1600);
});
$("micBtn").addEventListener("click", () => {
  if (!localStream) return;
  const track = localStream.getAudioTracks()[0];
  track.enabled = !track.enabled;
  $("micBtn").classList.toggle("off", !track.enabled);
  $("micBtn").querySelector("span").textContent = track.enabled ? "Mute" : "Unmute";
});
$("cameraBtn").addEventListener("click", () => {
  if (!localStream) return;
  const track = localStream.getVideoTracks()[0];
  track.enabled = !track.enabled;
  $("cameraBtn").classList.toggle("off", !track.enabled);
  $("cameraBtn").querySelector("span").textContent = track.enabled ? "Camera off" : "Camera on";
});
function cleanup() {
  if (pc) { pc.close(); pc = null; }
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  $("localVideo").srcObject = null;
  $("remoteVideo").srcObject = null;
  $("localPlaceholder").classList.remove("hidden");
  $("remotePlaceholder").classList.remove("hidden");
  pendingCandidates = [];
  roomCode = "";
}
$("hangupBtn").addEventListener("click", () => {
  if (roomCode) socket.emit("leave-room");
  cleanup();
  showHome("Call ended.");
});
window.addEventListener("beforeunload", cleanup);
