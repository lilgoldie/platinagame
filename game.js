const tg = window.Telegram.WebApp;
tg.expand();
try {
    tg.MainButton.hide();
    tg.disableClosingConfirmation();
} catch (e) { }
tg.ready();

// Audio State (Global)
let track1 = null; // Game music
let track2 = null; // Night mode music
let trackMenu = null; // Menu music
let trackBoss = null; // Boss music
let audioLoaded = false;

// Global Error Handler for user debugging
window.onerror = function (msg, url, lineNo, columnNo, error) {
    const dbg = document.getElementById('debug-status');
    if (dbg) {
        dbg.innerText = `JS Error: ${msg}`;
        dbg.style.color = "red";
    }
    return false;
};

// --- ONLINE BACKEND INTEGRATION ---
const urlParams = new URLSearchParams(window.location.search);
// API URL passed via start_param or direct query needs to be handled carefully.
// Telegram passes start_param in tg.initDataUnsafe.start_param if used.
// But we used direct url query in the bot button example. Let's use that.
let API_URL = urlParams.get('api');
let IMID = urlParams.get('imid'); // Telegram Game Message ID

// Fallback: If user didn't provide API URL via link, maybe we have a hardcoded one or disable online.
// let API_URL = "https://your-tunnel-url.trycloudflare.com"; 

// Get user data from URL params (since Telegram Games don't provide initData in inline mode)
let tgUser = tg.initDataUnsafe?.user;
if (!tgUser) {
    const userId = urlParams.get('user_id');
    const firstName = urlParams.get('first_name');
    const username = urlParams.get('username');
    if (userId) {
        tgUser = {
            id: parseInt(userId),
            first_name: decodeURIComponent(firstName || 'Player'),
            username: decodeURIComponent(username || 'unknown')
        };
    }
}

const bestScoreEl = document.getElementById('best-score');

async function syncUser() {
    console.log("DEBUG: syncUser called", { API_URL, tgUser });
    if (!API_URL || !tgUser) {
        const dbg = document.getElementById('debug-status');
        if (dbg) {
            if (!API_URL) dbg.innerText = "Check 1: Missing API URL";
            else if (!tgUser) dbg.innerText = "Check 1: Missing TG User Data";
        }
        return;
    }

    const dbg = document.getElementById('debug-status');
    if (dbg) dbg.innerText = "Check 2: Fetching data...";

    try {
        const res = await fetch(`${API_URL}/api/load?id=${tgUser.id}`, { cache: "no-store" });
        if (dbg) dbg.innerText = "Check 3: Response received...";

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = await res.json();
        if (dbg) dbg.innerText = "Check 4: JSON parsed";

        if (data) {
            // Update local state from server
            totalBalance = data.balance !== undefined ? data.balance : totalBalance;
            let bestScore = data.best_score || 0;

            // Sync Inventory from Server
            if (data.inventory && Array.isArray(data.inventory)) {
                const serverInv = data.inventory;
                serverInv.forEach(id => {
                    if (!purchasedLocs.includes(id)) purchasedLocs.push(id);
                });
                // Save merged back to local
                localStorage.setItem(KEY_INVENTORY, JSON.stringify(purchasedLocs));
            }

            // Update UI
            totalBalanceEl.innerText = totalBalance;
            balanceEl.innerText = `💰 ${totalBalance}`;
            if (bestScoreEl) bestScoreEl.innerText = `BEST: ${bestScore}`;

            // Debug: Success
            if (dbg) {
                dbg.innerText = "✅ Online";
                dbg.style.color = "#00ff00";
            }

            // Update storage to keep in sync
            if (tgUser) localStorage.setItem(`platinaBalance_${tgUser.id}`, totalBalance);
        }
    } catch (e) {
        console.error("Sync load failed", e);
        if (dbg) {
            dbg.innerText = `❌ Error: ${e.message}`;
            dbg.style.color = "#ff0000";
        }
        // Auto-retry connection
        setTimeout(() => {
            if (dbg) {
                dbg.innerText = "🔄 Reconnecting...";
                dbg.style.color = "#ffff00";
            }
            syncUser();
        }, 3000);
    }
}

async function saveProgress() {
    // Saves current balance and score
    if (!API_URL || !tgUser) return;

    try {
        const res = await fetch(`${API_URL}/api/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: tgUser.id,
                username: tgUser.username,
                first_name: tgUser.first_name,
                score: score, // Current run score
                balance: totalBalance,
                inventory: purchasedLocs,
                inline_message_id: IMID
            })
        });

        const data = await res.json();
        // Immediate UI Update from server response
        if (data && data.new_best !== undefined) {
            if (bestScoreEl) bestScoreEl.innerText = `BEST: ${data.new_best}`;
        }
    } catch (e) { console.error("Save failed", e); }
}

// Initial Sync - wait for any DOM to be ready
document.addEventListener('DOMContentLoaded', () => {
    syncUser();

    // --- BACKGROUND VIDEO LOADER ---
    const bgVideo = document.getElementById('bg-video');

    if (bgVideo) {
        // Standard behavior: Poster is visible by default (from HTML).

        // Check for explicitly restricted data mode
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        const isSaveData = conn && (conn.saveData === true || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g');

        if (isSaveData) {
            console.log("Optimization: Data Saver / Slow Connection detected. Keep Poster, skip video.");
            // Do not set src, do not load. Poster remains.
        } else {
            // Load Video
            if (bgVideo.dataset.src) {
                bgVideo.src = bgVideo.dataset.src;
                // bgVideo.load(); // Not strictly needed if src set, but good for explicit trigger

                var playPromise = bgVideo.play();
                if (playPromise !== undefined) {
                    playPromise.then(_ => {
                        // Video playback started
                        console.log("Background video playing");
                    }).catch(error => {
                        // Auto-play was prevented or load failed
                        console.log("Background video autoplay blocked/failed. Stats visible.", error);
                    });
                }
            }
        }
    }

    // --- GPU ACCELERATION HINTS REMOVED ---
    // (Caused visual bugs by overriding CSS transforms)
});

// ---------------------------------
// ---------------------------------

// Initialize Audio Objects Immediately
try {
    trackMenu = new Audio('aston.mp3'); trackMenu.loop = true; trackMenu.volume = 0.5;
    track1 = new Audio('liga.mp3'); track1.loop = true; track1.volume = 0.5;
    track2 = new Audio('matrix_music.mp3'); track2.loop = true; track2.volume = 0.5;
    trackBoss = new Audio('bossfight.mp3'); trackBoss.loop = true; trackBoss.volume = 0.6;

    // Try to auto-play menu music
    trackMenu.play().then(() => {
        audioLoaded = true;
    }).catch(e => {
        console.log("Autoplay blocked, waiting for interaction");
    });
} catch (e) { console.error("Audio init error", e); }

const player = document.getElementById('player');
const gameContainer = document.getElementById('game-container');
const bgVideo = document.getElementById('bg-video'); // Video background
const scoreEl = document.getElementById('score');
const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const finalScoreEl = document.getElementById('final-score');
const restartBtn = document.getElementById('restart-btn');
const menuBtn = document.getElementById('menu-btn');
const balanceEl = document.getElementById('balance');
const totalBalanceEl = document.getElementById('total-balance-value');

// Game Settings
// Game Settings
let ORBIT_RADIUS = 120; // Default, will be updated by resize
const PLAYER_SPEED = 0.05;
const BULLET_SPEED = 2;
const COIN_SPAWN_RATE = 2000;
const BULLET_SPAWN_RATE = 1500;

// Dimensions
let centerX = window.innerWidth / 2;
let centerY = window.innerHeight / 2;

function updateDimensions() {
    centerX = window.innerWidth / 2;
    centerY = window.innerHeight / 2;

    // Responsive Orbit Radius: 35% of the smaller screen dimension
    const minDim = Math.min(window.innerWidth, window.innerHeight);
    ORBIT_RADIUS = Math.max(100, minDim * 0.35); // At least 100px.

    // Update Orbit Path Visual
    const orbitPath = document.getElementById('orbit-path');
    if (orbitPath) {
        orbitPath.style.width = (ORBIT_RADIUS * 2) + 'px';
        orbitPath.style.height = (ORBIT_RADIUS * 2) + 'px';
    }
}
window.addEventListener('resize', updateDimensions);
updateDimensions(); // Initial call

// State
let isPlaying = false;
let score = 0;
// Use user-specific storage key to prevent shared balance on same device
const startBalance = tgUser ? (parseInt(localStorage.getItem(`platinaBalance_${tgUser.id}`)) || 0) : 0;
let totalBalance = startBalance;
let angle = 0;
let bullets = [];
// Variables
let coins = [];
let mysteryBox = null;
let isBonusRound = false;
let savedState = null;
let bonusTimeout = null;
let mysteryBoxAttempted = false;
let mysteryBoxSpawnedInGame = false;
// BOSS STATE
let isBossBattle = false;
let bossBattleOccurred = false;

// ... (Rest of state same) ...

// ... (startGame function) ...
function startGame() {
    // Prevent duplicate loops!
    cancelAnimationFrame(gameLoopId);

    // Load audio on first interaction (if not loaded)
    loadAudio();

    // Ensure player skin is up to date
    updateMenuAvatar();

    // Reset Boss Flag for New Game
    if (arguments[0] !== true) {
        bossBattleOccurred = false;
    }

    // SETUP LOCATION
    const loc = locationsData[selectedLocKey];

    // ... (Inside spawnBullet) ...
    // Determine bullet angle
    let bulletAngle;
    if (selectedLocKey === 'fun_time') {
        // NERFED FUNCTIONALITY:
        // Use a mix of predictive and direct aiming to be less "perfect"
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;

        if (Math.random() < 0.6) { // 60% Predictive (was 100%)
            // Estimate travel time
            const playerR = Math.hypot(Math.cos(angle) * sx, Math.sin(angle) * sy) * ORBIT_RADIUS;
            const timeToImpact = playerR / currentBulletSpeed;
            // Add slight randomness to time calculation to make it imperfect
            const fuzzyTime = timeToImpact * (0.9 + Math.random() * 0.2);

            const futureAngle = angle + (PLAYER_SPEED * direction * fuzzyTime);
            const predX = Math.cos(futureAngle) * ORBIT_RADIUS * sx;
            const predY = Math.sin(futureAngle) * ORBIT_RADIUS * sy;
            bulletAngle = Math.atan2(predY, predX);
        } else {
            // 40% Direct Shot (Easier to dodge if moving, harder if AFK)
            const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
            const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;
            // Aim at current pos
            bulletAngle = Math.atan2(playerY - centerY, playerX - centerX); // Simply angle relative to center
            // Wait, bullet spawns at center. Angle is just 'angle' variable? 
            // Yes, but we need atan2 for consistency if logic changes. 
            // actually player angle is explicitly 'angle', so just use that + randomness
            bulletAngle = angle + (Math.random() - 0.5) * 0.3; // High spread
        }
    } else {
        // ... (standard logic) ...
        const r = Math.random();
        // Difficulty scaling: Higher levels = more targeted shots
        const aimChance = Math.min(0.3 + (currentLevel * 0.05), 0.8); // Cap at 80% aimed shots
        // ...

        // ... (Inside enterBonusRound) ...
        // Apply Bonus Modifiers (Cap speed)
        currentBulletSpeed = newBaseSpeed * 1.1;
        if (currentBulletSpeed > 5) currentBulletSpeed = 5; // Hard cap for bonus round to prevent "impossible" speeds

        // Calculate Spawn Rate
        // ...

        // ... (Inside startBossBattle) ...
        function startBossBattle() {
            console.log("Starting Boss Battle via JS...");

            // Fix: Remove Focus from button so Spacebar doesn't re-trigger it
            if (document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            }

            isBossBattle = true;
            bossBattleOccurred = true;
            isPlaying = true; // FORCE GAME STATE

            // ... (Immunity/Loop setup) ...
            playerImmunityUntil = Date.now() + 2000;
            cancelAnimationFrame(gameLoopId);
            gameLoopId = requestAnimationFrame(gameLoop);

            // ... (UI Hiding) ...
            if (player) {
                player.classList.remove('hidden');
                player.style.transform = 'translate(-50%, -50%) rotate(0deg)';
            }
            if (startScreen) startScreen.classList.add('hidden');
            if (gameOverScreen) gameOverScreen.classList.add('hidden');
            if (balanceEl) balanceEl.classList.remove('hidden');

            // Music
            try {
                if (track1) { track1.pause(); track1.currentTime = 0; }
                const bossMusic = new Audio('bossfight.mp3');
                bossMusic.loop = true;
                bossMusic.volume = 0.6;
                bossMusic.play().catch(e => console.error("Music play fail", e));
                trackBoss = bossMusic;
            } catch (e) { }

            // Hide Orbit Path
            const orbitPath = document.getElementById('orbit-path');
            if (orbitPath) orbitPath.style.display = 'none';

            // BOSS BACKGROUND (FIX: Use Location Background, NO Video)
            // We do NOT enable video here. We keep whatever background 'startGame' set.
            // gameContainer.style.backgroundImage = 'none'; // REMOVED THIS LINE

            // Stop Helpers
            stopMusic();
            if (trackBoss) {
                trackBoss.currentTime = 0;
                trackBoss.play().catch(e => { });
            }

            // ... (Rest of logic) ...

            function updateBossBattle() {
                try {
                    // 1. Move Boss
                    const t = Date.now();
                    const amp = (window.innerWidth / 2) - 60;
                    bossX = centerX + Math.sin(t * 0.002) * amp;
                    bossY = 100;

                    const bossImg = document.getElementById('boss-entity');
                    if (bossImg) {
                        bossImg.style.left = `${bossX}px`;
                        bossImg.style.top = `${bossY}px`;
                    }

                    // 2. Move Player
                    let moveDir = 0;
                    if (joystickActive) {
                        moveDir = joystickDeltaX;
                    } else {
                        if (keyLeft) moveDir = -1;
                        if (keyRight) moveDir = 1;
                    }

                    // VISUAL DEBUG (Check if loop is frozen)
                    const dbg = document.getElementById('debug-status');
                    if (dbg) dbg.innerText = `BOSS LOOP: ${Math.floor(Date.now() / 100) % 1000} | X: ${Math.floor(playerBossX)}`;

                    const speed = 10 * timeScale;
                    playerBossX += moveDir * speed;

                    // Clamp
                    if (playerBossX < 30) playerBossX = 30;
                    if (playerBossX > window.innerWidth - 30) playerBossX = window.innerWidth - 30;

                    if (player) {
                        player.style.left = `${playerBossX}px`;
                        player.style.top = `${playerBossY}px`;
                        player.style.transform = 'translate(-50%, -50%) rotate(0deg)';

                        // Visual Immunity
                        if (Date.now() < playerImmunityUntil) {
                            player.style.opacity = (Math.floor(Date.now() / 100) % 2 === 0) ? '0.5' : '1';
                        } else {
                            player.style.opacity = '1';
                        }
                    }

                    // 3. Boss Shoots
                    if (Date.now() - lastBossShot > 800) {
                        spawnBossBullet();
                        lastBossShot = Date.now();
                    }

                    // 4. Update Projectiles
                    updateBossProjectiles();
                } catch (e) {
                    console.error("Boss Update Error:", e);
                }
            }

            function spawnBossBullet() {
                const startX = bossX;
                const startY = bossY + 60; // Bottom of boss

                // Mode Selection:
                // 1. Spread (Low HP)
                // 2. Targeted (Prevent Camping)
                // 3. Normal (Down)
                const r = Math.random();
                let mode = 'normal';

                if (bossHP < 30 && r < 0.4) mode = 'spread';
                else if (r < 0.6) mode = 'target'; // 60% chance to aim at player
                else mode = 'normal';

                const createBullet = (vx, vy) => {
                    const b = document.createElement('div');
                    b.className = 'boss-bullet';
                    gameContainer.appendChild(b);
                    bossBullets.push({ el: b, x: startX, y: startY, vx: vx, vy: vy });
                };

                if (mode === 'spread') {
                    const speed = 5;
                    // 3-way
                    createBullet(0, speed); // Down
                    createBullet(-speed * 0.5, speed * 0.86); // Left-ish
                    createBullet(speed * 0.5, speed * 0.86); // Right-ish
                }
                else if (mode === 'target') {
                    const speed = 6; // Targeted is slightly faster
                    const dx = playerBossX - startX;
                    const dy = playerBossY - startY;
                    const dist = Math.hypot(dx, dy);

                    if (dist > 0) {
                        createBullet((dx / dist) * speed, (dy / dist) * speed);
                    } else {
                        createBullet(0, speed);
                    }
                }
                else {
                    // Normal (Wiggle a bit)
                    createBullet((Math.random() - 0.5) * 2, 5);
                }
            }

            function firePlayerProjectile() {
                if (!isBossBattle) return;
                if (Date.now() - lastPlayerShot < 150) return;
                lastPlayerShot = Date.now();

                const p = document.createElement('div');
                p.className = 'player-projectile';
                gameContainer.appendChild(p);

                playerProjectiles.push({
                    el: p,
                    x: playerBossX,
                    y: playerBossY - 40,
                    vx: 0,
                    vy: -20 // Straight Up
                });

                if (tg.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
            }

            function updateBossProjectiles() {
                // Boss Bullets
                for (let i = bossBullets.length - 1; i >= 0; i--) {
                    const b = bossBullets[i];
                    b.x += b.vx;
                    b.y += b.vy;
                    b.el.style.left = `${b.x}px`;
                    b.el.style.top = `${b.y}px`;

                    // Rect Collision Player (approx 60x60)
                    // Check immunity
                    if (Date.now() < playerImmunityUntil) {
                        // Blink effect is handled in player update
                    } else {
                        if (Math.abs(b.x - playerBossX) < 30 && Math.abs(b.y - playerBossY) < 30) {
                            gameOver(); return;
                        }
                    }
                    if (b.y > window.innerHeight) { b.el.remove(); bossBullets.splice(i, 1); }
                }

                // Player Projectiles
                for (let i = playerProjectiles.length - 1; i >= 0; i--) {
                    const p = playerProjectiles[i];
                    p.x += p.vx;
                    p.y += p.vy;
                    p.el.style.left = `${p.x}px`;
                    p.el.style.top = `${p.y}px`;

                    // Rect Collision Boss (approx 80x80)
                    if (Math.abs(p.x - bossX) < 40 && Math.abs(p.y - bossY) < 60) {
                        bossHP -= 4;
                        bossHpFill.style.width = `${(bossHP / bossMaxHP) * 100}%`;
                        p.el.remove();
                        playerProjectiles.splice(i, 1);

                        bossEntity.style.filter = "drop-shadow(0 0 30px red) brightness(2)";
                        setTimeout(() => bossEntity.style.filter = "drop-shadow(0 0 20px rgba(255,0,0,0.6))", 50);

                        if (bossHP <= 0) bossVictory();
                        continue;
                    }
                    if (p.y < -50) { p.el.remove(); playerProjectiles.splice(i, 1); }
                }
            }

            function bossVictory() {
                isBossBattle = false;

                // Cleanup
                bossBullets.forEach(b => b.el.remove());
                bossBullets = [];
                playerProjectiles.forEach(p => p.el.remove());
                playerProjectiles = [];

                const bhud = document.getElementById('boss-hud');
                if (bhud) bhud.classList.add('hidden');

                // Cleanup controls and pointer events
                const bctrl = document.getElementById('boss-controls');
                if (bctrl) {
                    bctrl.classList.add('hidden');
                    bctrl.style.pointerEvents = 'none';

                    // Reset stick visual
                    const knob = document.getElementById('joystick-knob');
                    if (knob) knob.style.transform = 'translate(-50%, -50%)';
                }

                const ui = document.getElementById('ui-layer');
                if (ui) ui.classList.remove('boss-mode');

                // Reward
                totalBalance += 1000;
                score += 500;
                if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');

                // Show center base again
                const centerBase = document.getElementById('center-base');
                if (centerBase) centerBase.style.display = 'block';

                // Resume standard spawning
                bulletInterval = setInterval(spawnBullet, currentSpawnRate / timeScale);
                spawnCoinsCircle();

                // Reset Music
                if (trackBoss) {
                    trackBoss.pause();
                    trackBoss.currentTime = 0;
                }
                if (track1) {
                    track1.play().catch(e => console.error("Resume main music failed", e));
                }
            }

            function gameOver() {
                if (isBonusRound) {
                    // If died in bonus round, just return to normal
                    exitBonusRound();
                    return;
                }

                bossBullets.forEach(b => b.el.remove());
                playerProjectiles.forEach(p => p.el.remove());
                bossHud.classList.add('hidden');
                bossControls.classList.add('hidden');
                isBossBattle = false;

                // RESTORE MENU VIDEO (Important!)
                if (bgVideo) {
                    bgVideo.style.display = 'block'; // Make sure it's visible if hidden
                    // Only reset if it was changed (boss mode)
                    if (bgVideo.src.includes('bossfon')) {
                        bgVideo.src = 'bg_optimized_v2.mp4';
                        bgVideo.play().catch(e => console.log(e));
                    }
                }

                // Show center base again
                const centerBase = document.getElementById('center-base');
                if (centerBase) centerBase.style.display = 'block';

                // Show Orbit Path
                const orbitPath = document.getElementById('orbit-path');
                if (orbitPath) orbitPath.style.display = 'block';

                isPlaying = false;
                if (mysteryBox) {
                    mysteryBox.el.remove();
                    mysteryBox = null;
                }
                clearInterval(bulletInterval);
                clearInterval(coinInterval);
                cancelAnimationFrame(gameLoopId);
                stopMusic();

                finalScoreEl.innerText = score;
                totalBalanceEl.innerText = totalBalance; // Update menu balance
                gameOverScreen.classList.remove('hidden');
                if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');

                // Hide game balance, show in menu/gameover
                balanceEl.classList.add('hidden');

                saveProgress(); // Submit score and balance to server
            }

            function returnToMenu() {
                isPlaying = false;
                clearInterval(bulletInterval);
                clearInterval(coinInterval);
                cancelAnimationFrame(gameLoopId);

                // Play Menu Music
                playMusic(trackMenu);

                // Clear entities
                bullets.forEach(b => b.el.remove());
                coins.forEach(c => c.el.remove());
                bullets = [];
                coins = [];

                // Show menu, hide game over
                gameOverScreen.classList.add('hidden');
                startScreen.classList.remove('hidden');
                gameContainer.classList.remove('night-mode');

                // Show Menu Video
                if (bgVideo) {
                    bgVideo.style.display = 'block';
                    if (bgVideo.src.includes('bossfon')) {
                        bgVideo.src = 'bg_optimized_v2.mp4';
                        bgVideo.play().catch(e => console.log(e));
                    }
                }

                // Hide player and balance
                player.classList.add('hidden');
                balanceEl.classList.add('hidden');

                // Update menu balance
                totalBalanceEl.innerText = totalBalance;
            }
