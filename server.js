const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Serve static files
app.use(express.static(path.join(__dirname, '/')));

// Game State
let players = {};
let bullets = [];
const SCREEN_WIDTH = 800;
const SCREEN_HEIGHT = 600;
const TANK_SIZE = 30;

io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // Initial Player Setup (Waiting for login)
    socket.on('joinGame', (userData) => {
        players[socket.id] = {
            id: socket.id,
            x: Math.random() * (SCREEN_WIDTH - 100) + 50,
            y: Math.random() * (SCREEN_HEIGHT - 100) + 50,
            angle: 0,
            color: Math.random() > 0.5 ? '#e74c3c' : '#3498db', // Random Team Red/Blue
            name: userData.name || `Player ${socket.id.substr(0,4)}`,
            score: 0,
            health: 100,
            maxHealth: 100,
            isDead: false
        };
        // Send initial state to the new player
        socket.emit('currentPlayers', players);
        // Broadcast new player to others
        socket.broadcast.emit('newPlayer', players[socket.id]);
    });

    // Handle Movement
    socket.on('playerInput', (inputData) => {
        if (!players[socket.id] || players[socket.id].isDead) return;
        
        const player = players[socket.id];
        const TANK_SPEED = 3;
        const ROTATION_SPEED = 0.05;

        // Rotation
        if (inputData.left) player.angle -= ROTATION_SPEED;
        if (inputData.right) player.angle += ROTATION_SPEED;

        // Movement
        if (inputData.up) {
            player.x += Math.cos(player.angle) * TANK_SPEED;
            player.y += Math.sin(player.angle) * TANK_SPEED;
        }
        if (inputData.down) {
            player.x -= Math.cos(player.angle) * TANK_SPEED;
            player.y -= Math.sin(player.angle) * TANK_SPEED;
        }

        // Boundaries
        player.x = Math.max(TANK_SIZE/2, Math.min(SCREEN_WIDTH - TANK_SIZE/2, player.x));
        player.y = Math.max(TANK_SIZE/2, Math.min(SCREEN_HEIGHT - TANK_SIZE/2, player.y));
        
        // Broadcast movement
        io.emit('playerMoved', player);
    });

    // Handle Shooting
    socket.on('shoot', () => {
        if (!players[socket.id] || players[socket.id].isDead) return;
        const player = players[socket.id];
        const muzzleLength = TANK_SIZE / 2 + 5;
        
        const bullet = {
            id: Math.random().toString(36).substr(2, 9),
            ownerId: socket.id,
            x: player.x + Math.cos(player.angle) * muzzleLength,
            y: player.y + Math.sin(player.angle) * muzzleLength,
            angle: player.angle,
            speed: 5
        };
        bullets.push(bullet);
        io.emit('bulletFired', bullet);
    });

    socket.on('respawn', () => {
        if (players[socket.id]) {
            players[socket.id].isDead = false;
            players[socket.id].health = 100;
            players[socket.id].x = Math.random() * (SCREEN_WIDTH - 100) + 50;
            players[socket.id].y = Math.random() * (SCREEN_HEIGHT - 100) + 50;
            io.emit('playerRespawned', players[socket.id]);
        }
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
        delete players[socket.id];
        io.emit('userDisconnect', socket.id);
    });
});

// Server Loop (Physics)
setInterval(() => {
    // Update Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += Math.cos(b.angle) * b.speed;
        b.y += Math.sin(b.angle) * b.speed;

        // Remove if off screen
        if (b.x < 0 || b.x > SCREEN_WIDTH || b.y < 0 || b.y > SCREEN_HEIGHT) {
            bullets.splice(i, 1);
            continue;
        }

        // Collision Check (Bullet vs Players)
        for (let id in players) {
            if (b.ownerId !== id) { // Don't shoot yourself
                const p = players[id];
                if (p.isDead) continue; // Don't hit dead players

                const dx = b.x - p.x;
                const dy = b.y - p.y;
                const dist = Math.sqrt(dx*dx + dy*dy);
                
                if (dist < TANK_SIZE/2 + 3) {
                    // HIT!
                    p.health -= 10;
                    
                    if (players[b.ownerId]) players[b.ownerId].score += 10;

                    // Check Death
                    if (p.health <= 0) {
                        p.health = 0;
                        p.isDead = true;
                        // Award kill bonus
                        if (players[b.ownerId]) players[b.ownerId].score += 50;
                        
                        io.emit('playerDied', { id: id, killerId: b.ownerId });
                        io.to(id).emit('gameOver', { score: p.score, killer: players[b.ownerId]?.name });
                    } else {
                        io.emit('playerHit', { id: id, health: p.health, scoreId: b.ownerId, score: players[b.ownerId]?.score });
                    }
                    
                    bullets.splice(i, 1);
                    break; 
                }
            }
        }
    }
}, 1000 / 60); // 60 TPS

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
