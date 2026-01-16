// --- CONFIGURATION ---
// When you deploy to Render, replace this with your Render URL!
// Example: const SERVER_URL = "https://your-game-name.onrender.com";
const SERVER_URL = "http://localhost:3000"; 

const socket = io(SERVER_URL);

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const gameOverOverlay = document.getElementById('gameOverOverlay');
const respawnBtn = document.getElementById('respawnBtn');
const finalScoreSpan = document.getElementById('finalScore');
const healthDisplay = document.getElementById('health-display');
const wastedText = document.getElementById('wastedText');

// Game Constants
const TANK_SIZE = 30;
const BULLET_RADIUS = 3;

// Game State
let players = {};
let bullets = [];
let myId = null;
let isDead = false;

// --- LOGIN LOGIC ---
googleLoginBtn.addEventListener('click', () => {
    // Simulate Google Login
    const mockUser = {
        name: "Google User (" + Math.floor(Math.random()*1000) + ")",
        provider: "google"
    };
    startGame(mockUser);
});

guestLoginBtn.addEventListener('click', () => {
    const name = usernameInput.value || "Guest";
    startGame({ name: name, provider: "guest" });
});

respawnBtn.addEventListener('click', () => {
    socket.emit('respawn');
    gameOverOverlay.style.display = 'none';
    isDead = false;
});

function startGame(userData) {
    loginOverlay.style.display = 'none';
    socket.emit('joinGame', userData);
}

// --- SOCKET EVENTS ---

socket.on('connect', () => {
    myId = socket.id;
    console.log("Connected with ID:", myId);
});

// Sync entire player list (initial)
socket.on('currentPlayers', (serverPlayers) => {
    players = serverPlayers;
    if (players[myId]) {
        updateHealthUI(players[myId].health);
    }
});

// New player joined
socket.on('newPlayer', (playerInfo) => {
    players[playerInfo.id] = playerInfo;
});

// Player moved
socket.on('playerMoved', (playerInfo) => {
    if (players[playerInfo.id]) {
        // preserve local score/health if not in payload (though usually full obj is sent)
        players[playerInfo.id] = { ...players[playerInfo.id], ...playerInfo };
    } else {
        players[playerInfo.id] = playerInfo;
    }
    
    // Update my health UI if it's me
    if (playerInfo.id === myId) {
        updateHealthUI(playerInfo.health);
    }
});

socket.on('playerRespawned', (playerInfo) => {
    players[playerInfo.id] = playerInfo;
    if (playerInfo.id === myId) {
        isDead = false;
        gameOverOverlay.style.display = 'none';
        updateHealthUI(100);
    }
});

// User disconnected
socket.on('userDisconnect', (id) => {
    delete players[id];
});

// Bullet fired
socket.on('bulletFired', (bullet) => {
    bullets.push(bullet);
});

// Hit event
socket.on('playerHit', (data) => {
    if (players[data.id]) {
        players[data.id].health = data.health;
    }
    if (players[data.scoreId]) {
        players[data.scoreId].score = data.score;
        updateScoreBoard();
    }
    
    // Update my UI
    if (data.id === myId) {
        updateHealthUI(data.health);
    }
});

socket.on('playerDied', (data) => {
    if (players[data.id]) {
        players[data.id].isDead = true;
        players[data.id].health = 0;
    }
});

socket.on('gameOver', (data) => {
    isDead = true;
    finalScoreSpan.innerText = data.score;
    wastedText.innerText = data.killer ? `KILLED BY ${data.killer}` : "WASTED";
    gameOverOverlay.style.display = 'flex';
});

function updateHealthUI(health) {
    if (health === undefined) return;
    healthDisplay.innerText = `HP: ${health}%`;
    healthDisplay.style.color = health > 50 ? '#2ecc71' : (health > 20 ? '#f1c40f' : '#e74c3c');
}

function updateScoreBoard() {
    // Simple top scorer display logic or just console for now
    // Ideally update HTML scoreboard based on teams
}

// --- INPUT HANDLING ---
const keys = { w: false, a: false, s: false, d: false, space: false };

window.addEventListener('keydown', (e) => {
    if (isDead) return;

    if (e.key === " " || e.key === "Spacebar") {
        socket.emit('shoot');
    }
    
    const keyMap = { 'w': 'up', 'a': 'left', 's': 'down', 'd': 'right' };
    if (keyMap[e.key]) {
        keys[e.key] = true;
        sendInput();
    }
});

window.addEventListener('keyup', (e) => {
    const keyMap = { 'w': 'up', 'a': 'left', 's': 'down', 'd': 'right' };
    if (keyMap[e.key]) {
        keys[e.key] = false;
        sendInput();
    }
});

function sendInput() {
    if (isDead) return;
    socket.emit('playerInput', {
        up: keys.w,
        down: keys.s,
        left: keys.a,
        right: keys.d
    });
}

// --- GAME LOOP ---
function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Walls (Static for now, should match server)
    // We'll hardcode the same walls as before for visual consistency
    ctx.fillStyle = '#7f8c8d';
    // Mid Vertical
    ctx.fillRect(300, 150, 20, 300);
    ctx.fillRect(480, 150, 20, 300);
    // Horizontal
    ctx.fillRect(100, 400, 200, 20);
    ctx.fillRect(500, 200, 200, 20);


    // Draw Players
    for (let id in players) {
        const p = players[id];
        if (p.isDead) continue; // Don't draw dead players

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        
        ctx.fillStyle = p.color;
        ctx.fillRect(-TANK_SIZE/2, -TANK_SIZE/2, TANK_SIZE, TANK_SIZE);
        
        ctx.fillStyle = '#111';
        ctx.fillRect(0, -5, TANK_SIZE/2 + 5, 10);
        
        // Name tag
        ctx.restore();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 12px Arial";
        ctx.textAlign = "center";
        
        // Optional: Add shadow for better contrast
        ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
        ctx.shadowBlur = 4;
        ctx.fillText(p.name, p.x, p.y - 25);
        ctx.shadowBlur = 0; // Reset shadow
    }

    // Draw Bullets (Client side prediction / interpolation - purely visual based on server events)
    // For simplicity, we just render what we have locally + update them
    for (let i = bullets.length - 1; i >= 0; i--) {
        let b = bullets[i];
        b.x += Math.cos(b.angle) * b.speed;
        b.y += Math.sin(b.angle) * b.speed;
        
        ctx.beginPath();
        ctx.arc(b.x, b.y, BULLET_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();

        // Remove if far off screen (simple cleanup)
        if (b.x < 0 || b.x > 800 || b.y < 0 || b.y > 600) {
            bullets.splice(i, 1);
        }
    }

    requestAnimationFrame(render);
}

render();
