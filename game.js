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

    // --- GPU ACCELERATION HINTS ---
    // Keep this for performance
    const styleSheet = document.createElement("style");
    styleSheet.innerText = `
        .bullet, .coin, #player, #center-base {
            will-change: transform;
            transform: translate3d(0,0,0);
        }
    `;
    document.head.appendChild(styleSheet);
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
const ORBIT_RADIUS = 120; // Radius of player orbit in px
const PLAYER_SPEED = 0.05; // Radian per frame
const BULLET_SPEED = 2; // Px per frame
const COIN_SPAWN_RATE = 2000;
const BULLET_SPAWN_RATE = 1500;

// State
let isPlaying = false;
let score = 0;
// Use user-specific storage key to prevent shared balance on same device
const startBalance = tgUser ? (parseInt(localStorage.getItem(`platinaBalance_${tgUser.id}`)) || 0) : 0;
let totalBalance = startBalance;
let angle = 0; // Player angle in radians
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
let bossBattleOccurred = false; // Trigger only once per run?
let bossHP = 100;
let bossMaxHP = 100;
let bossX = 0; // Relative to center usage or screen usage? Screen X.
let bossY = 80;
let bossDirection = 1;
let bossBullets = [];
let playerProjectiles = [];
let lastBossShot = 0;
let lastPlayerShot = 0;
// Player Boss Position state (Globals)
let playerBossX = 0;
let playerBossY = 0;

// BOSS CONTROLS STATE
let keyLeft = false;
let keyRight = false;
let joystickActive = false;
let joystickDeltaX = 0;

let gameLoopId;
let bulletInterval;
let coinInterval;

// Update balance display on load
balanceEl.innerText = `💰 ${totalBalance}`;
totalBalanceEl.innerText = totalBalance;

// DEBUG: Show API URL status immediately
const dbg = document.getElementById('debug-status');
if (dbg) {
    if (!API_URL) dbg.innerText = "Check 1: No API URL in link";
    else dbg.innerText = "Check 1: API URL Found";
}

// Dimensions
let centerX = window.innerWidth / 2;
let centerY = window.innerHeight / 2;

// Resize handler
window.addEventListener('resize', () => {
    centerX = window.innerWidth / 2;
    centerY = window.innerHeight / 2;
});

// Controls
let direction = 1; // 1 = Clockwise, -1 = Counter-Clockwise

let baseSpeed = PLAYER_SPEED;
let timeScale = 1.0; // Global time dilation for smooth acceleration

// Handle input (Touch, click, spacebar) to reverse direction
const toggleDirection = (e) => {
    if (!isPlaying) return;

    // Prevent default browser behavior for touch (scrolling/zoom)
    if (e.type === 'touchstart') e.preventDefault();

    direction *= -1; // Switch direction
};

// BOSS INPUTS (Joystick & Keyboard)
const joystickZone = document.getElementById('joystick-zone');
const joystickKnob = document.getElementById('joystick-knob');
const bossFireBtn = document.getElementById('boss-fire-btn');

// 1. Joystick Logic
if (joystickZone && joystickKnob) {
    joystickZone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        joystickActive = true;
        updateJoystick(e.touches[0].clientX);
    }, { passive: false });

    joystickZone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (joystickActive) {
            updateJoystick(e.touches[0].clientX);
        }
    }, { passive: false });

    joystickZone.addEventListener('touchend', (e) => {
        e.preventDefault();
        joystickActive = false;
        joystickDeltaX = 0;
        joystickKnob.style.transform = `translate(-50%, -50%)`;
    });
}

function updateJoystick(clientX) {
    if (!joystickZone) return;
    const rect = joystickZone.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const maxDist = rect.width / 2 - 20; // Padding

    let delta = clientX - centerX;
    // Clamp
    if (delta > maxDist) delta = maxDist;
    if (delta < -maxDist) delta = -maxDist;

    // Move Knob
    joystickKnob.style.transform = `translate(calc(-50% + ${delta}px), -50%)`;

    // Normalize -1 to 1 for speed
    joystickDeltaX = delta / maxDist;
}

// 2. Fire Button
if (bossFireBtn) {
    bossFireBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        firePlayerProjectile();
    }, { passive: false });
    bossFireBtn.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        firePlayerProjectile();
    });
}

// 3. Global Inputs (Orbit + Boss)
document.addEventListener('touchstart', (e) => {
    // Only toggle direction if NOT touching controls
    if (e.target.closest('#boss-controls')) return;
    toggleDirection(e);
}, { passive: false });

document.addEventListener('mousedown', (e) => {
    if (e.target.closest('#boss-controls')) return;
    toggleDirection(e);
});

// Keyboard
document.addEventListener('keydown', (e) => {
    if (isBossBattle) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keyLeft = true;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keyRight = true;
        if (e.code === 'Space') firePlayerProjectile();
    } else {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
            toggleDirection(e);
        }
    }
});

document.addEventListener('keyup', (e) => {
    if (isBossBattle) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keyLeft = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keyRight = false;
    }
});

// Prevent start/restart buttons from triggering immediate direction switch
const playBtn = document.getElementById('play-btn');
const locationsBtn = document.getElementById('locations-btn');

playBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startGame();
});

// Locations System
const locationsData = {
    'liga': {
        id: 'liga',
        name: 'liga la sosa',
        price: 0,
        trackUrl: 'liga.mp3',
        bossImg: 'liga_boss.png',
        bgImg: 'clouds_hq.png'
    },
    'matrix': {
        id: 'matrix',
        name: 'НЕО',
        price: 20000,
        trackUrl: 'matrix_music.mp3',
        bossImg: 'matrix_boss.png',
        bgImg: 'matrix.png'
    },
    'santa': {
        id: 'santa',
        name: 'Санта Клаус',
        price: 50000,
        trackUrl: 'santa.mp3', // Placeholder music
        bossImg: 'santa_boss.png',
        bgImg: 'santa_bg.jpg',
        bulletType: 'snowflake'
    },
    'fun_time': {
        id: 'fun_time',
        name: 'Время на веселье',
        price: 100000,
        trackUrl: 'fun.mp3',
        bossImg: 'forfun.png',
        bgImg: '', // Pure black background
        bulletType: 'fireball',
        centerWidth: 200,
        centerHeight: 280,
        scaleX: 1.1,
        scaleY: 1.5,
        speedMultiplier: 1.5
    }
};

// Storage Keys
const userSuffix = tgUser ? `_${tgUser.id}` : '';
const KEY_INVENTORY = `platinaPurchasedLocs${userSuffix}`;
const KEY_SELECTED_LOC = `platinaSelectedLoc${userSuffix}`;
const KEY_SELECTED_SKIN = `platinaSelectedSkin${userSuffix}`;

let purchasedLocs = JSON.parse(localStorage.getItem(KEY_INVENTORY)) || ['liga', 'skin_default'];
let selectedLocKey = localStorage.getItem(KEY_SELECTED_LOC) || 'liga';

const locationsScreen = document.getElementById('locations-screen');
const locationsList = document.getElementById('locations-list');
const backToMenuBtn = document.getElementById('back-to-menu-btn');
const locBalanceEl = document.getElementById('loc-balance');

locationsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    renderLocations();
    // Update balance in locations menu
    if (locBalanceEl) locBalanceEl.innerText = `💰 ${totalBalance}`;

    startScreen.classList.add('hidden');
    locationsScreen.classList.remove('hidden');
});

backToMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    locationsScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
});

function renderLocations() {
    locationsList.innerHTML = '';

    Object.values(locationsData).forEach(loc => {
        const isPurchased = purchasedLocs.includes(loc.id);
        const isSelected = selectedLocKey === loc.id;

        const card = document.createElement('div');
        card.className = `location-card ${isSelected ? 'selected' : ''}`;

        let btnHtml = '';
        if (isSelected) {
            btnHtml = `<button class="loc-btn" style="background: #4caf50; color: #fff; cursor: default;">SELECTED</button>`;
        } else if (isPurchased) {
            // Prevent event bubbling just in case, but onclick handles card click
            btnHtml = `<button class="loc-btn" style="background: #03dac6;" onclick="event.stopPropagation(); window.selectLocation('${loc.id}')">SELECT</button>`;
        } else {
            btnHtml = `<button class="loc-btn" style="background: #cf6679;" onclick="event.stopPropagation(); window.buyLocation('${loc.id}')">BUY</button>`;
        }

        let priceHtml = '';
        if (isSelected || isPurchased) {
            priceHtml = `<div class="loc-price" style="color: #03dac6; opacity: 0.7;">OWNED</div>`;
        } else {
            priceHtml = `<div class="loc-price">${loc.price === 0 ? 'FREE' : loc.price + '$'}</div>`;
        }

        // New horizontal structure
        card.innerHTML = `
            <img src="${loc.bossImg}" class="location-icon" alt="${loc.name}">
            <div class="loc-info">
                <div class="loc-name">${loc.name}</div>
                ${priceHtml}
            </div>
            ${btnHtml}
        `;

        // Make whole card clickable for select if purchased
        if (isPurchased && !isSelected) {
            card.onclick = () => window.selectLocation(loc.id);
        }

        locationsList.appendChild(card);
    });
}

// Global scope for onclick
window.selectLocation = (id) => {
    selectedLocKey = id;
    localStorage.setItem(KEY_SELECTED_LOC, id);
    if (tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    renderLocations();
};

window.buyLocation = (id) => {
    const loc = locationsData[id];
    if (totalBalance >= loc.price) {
        // Buy
        totalBalance -= loc.price;
        purchasedLocs.push(id);

        // Save
        localStorage.setItem(`platinaBalance${userSuffix}`, totalBalance);
        localStorage.setItem(KEY_INVENTORY, JSON.stringify(purchasedLocs));

        // Update UI
        totalBalanceEl.innerText = totalBalance;
        balanceEl.innerText = `💰 ${totalBalance}`;
        if (locBalanceEl) locBalanceEl.innerText = `💰 ${totalBalance}`; // Update menu balance

        saveProgress(); // Sync new balance after purchase

        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');

        // Auto select
        window.selectLocation(id);
    } else {
        // No money
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
        alert(`Need ${loc.price}$! You have ${totalBalance}$`);
    }
};

window.closeLocationsMenu = () => {
    locationsScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
    // Hide balance in loc menu just in case
};

// --- SKINS SYSTEM ---
const skinsData = [
    { id: 'skin_default', name: 'Basic', price: 0, img: '1769085933769.png' },
    { id: 'skin_goblin', name: 'Goblin', price: 100000, img: 'skin_goblin.png' },
    { id: 'skin_cyborg', name: 'Cyborg', price: 200000, img: 'cyborg.png' },
    { id: 'skin_neo', name: 'Neo', price: 1000000, img: 'skin_neo.png' }
];

let selectedSkinKey = localStorage.getItem(KEY_SELECTED_SKIN) || 'skin_default';
// Ensure default skin is owned (add to inventory if missing)
if (!purchasedLocs.includes('skin_default')) {
    purchasedLocs.push('skin_default');
    localStorage.setItem(KEY_INVENTORY, JSON.stringify(purchasedLocs));
}

const skinsBtn = document.getElementById('skins-btn');
const skinsScreen = document.getElementById('skins-screen');
const skinBalanceEl = document.getElementById('skin-balance');
const prevSkinBtn = document.getElementById('prev-skin-btn');
const nextSkinBtn = document.getElementById('next-skin-btn');
const currentSkinCard = document.getElementById('current-skin-card');

let currentSkinIndex = 0;

function updateMenuAvatar() {
    const avatar = document.getElementById('menu-avatar');
    if (avatar) {
        const skin = skinsData.find(s => s.id === selectedSkinKey) || skinsData[0];
        avatar.src = skin.img;

        // Also update in-game player
        if (player) player.style.backgroundImage = `url('${skin.img}')`;
    }
}
// Call immediately to set initial avatar
updateMenuAvatar();

function renderSkinCard() {
    const skin = skinsData[currentSkinIndex];
    const isPurchased = purchasedLocs.includes(skin.id);
    const isSelected = selectedSkinKey === skin.id;

    let btnHtml = '';
    let priceHtml = '';

    if (isSelected) {
        btnHtml = `<button class="loc-btn" style="background: #4caf50; color: #fff; cursor: default;">SELECTED</button>`;
        priceHtml = '<div class="skin-price" style="color: #4caf50; opacity: 0.7;">OWNED</div>';
    } else if (isPurchased) {
        btnHtml = `<button class="loc-btn" style="background: #bb86fc;" onclick="event.stopPropagation(); window.selectSkin('${skin.id}')">SELECT</button>`;
        priceHtml = '<div class="skin-price" style="color: #bb86fc; opacity: 0.7;">OWNED</div>';
    } else {
        btnHtml = `<button class="loc-btn" style="background: #cf6679;" onclick="event.stopPropagation(); window.buySkin('${skin.id}')">BUY</button>`;
        priceHtml = `<div class="skin-price">${skin.price.toLocaleString()}$</div>`;
    }

    currentSkinCard.innerHTML = `
        <img src="${skin.img}" class="skin-preview" alt="${skin.name}">
        <div class="skin-name">${skin.name}</div>
        ${priceHtml}
        ${btnHtml}
    `;
}

if (skinsBtn) {
    skinsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startScreen.classList.add('hidden');
        skinsScreen.classList.remove('hidden');
        if (skinBalanceEl) skinBalanceEl.innerText = `💰 ${totalBalance}`;
        renderSkinCard();
    });
}

if (prevSkinBtn) {
    prevSkinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        currentSkinIndex--;
        if (currentSkinIndex < 0) currentSkinIndex = skinsData.length - 1;
        renderSkinCard();
    });
}

if (nextSkinBtn) {
    nextSkinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        currentSkinIndex++;
        if (currentSkinIndex >= skinsData.length) currentSkinIndex = 0;
        renderSkinCard();
    });
}

window.closeSkinsMenu = () => {
    skinsScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
};

window.buySkin = (id) => {
    const skin = skinsData.find(s => s.id === id);
    if (totalBalance >= skin.price) {
        totalBalance -= skin.price;
        purchasedLocs.push(id);

        // Save
        if (tgUser) localStorage.setItem(`platinaBalance_${tgUser.id}`, totalBalance);
        localStorage.setItem(KEY_INVENTORY, JSON.stringify(purchasedLocs));

        // UI
        totalBalanceEl.innerText = totalBalance;
        balanceEl.innerText = `💰 ${totalBalance}`;
        if (skinBalanceEl) skinBalanceEl.innerText = `💰 ${totalBalance}`;

        saveProgress();
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');

        renderSkinCard();
    } else {
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
        alert(`Need ${skin.price}$!`);
    }
};

window.selectSkin = (id) => {
    selectedSkinKey = id;
    localStorage.setItem(KEY_SELECTED_SKIN, id);
    if (tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    updateMenuAvatar();
    renderSkinCard();
};


restartBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startGame();
});

menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    returnToMenu();
});

// Game Params (Mutable)
let currentBulletSpeed = BULLET_SPEED;
let currentSpawnRate = BULLET_SPAWN_RATE;
let currentLevel = 1;

// Audio loading logic

function loadAudio() {
    if (audioLoaded) return;
    audioLoaded = true;

    trackMenu = new Audio('aston.mp3');
    trackMenu.loop = true;
    trackMenu.volume = 0.5;
    trackMenu.preload = 'auto';

    track1 = new Audio('liga.mp3');
    track1.loop = true;
    track1.volume = 0.5;
    track1.preload = 'auto';

    track2 = new Audio('matrix_music.mp3');
    track2.loop = true;
    track2.volume = 0.5;
    track2.preload = 'auto';

    trackBoss = new Audio('bossfight.mp3');
    trackBoss.loop = true;
    trackBoss.volume = 0.6;
    trackBoss.preload = 'auto';
}

function playMusic(track) {
    if (!track) return;

    // Stop all first (except the one requested if it's already playing, but simplest is stop all)
    // Actually, pause others
    if (track1 && track !== track1) track1.pause();
    if (track2 && track !== track2) track2.pause();
    if (trackMenu && track !== trackMenu) trackMenu.pause();

    // Play requested
    // If it's already playing, leave it? Or restart? Use currentTime=0 to restart loop or just ensure playing.
    if (track.paused) {
        track.currentTime = 0; // Always start from beginning
        track.play().catch(e => console.log("Audio play failed (waiting for interaction)", e));
    }
}

function stopMusic() {
    if (track1) track1.pause();
    if (track2) track2.pause();
    if (trackMenu) trackMenu.pause();
    if (trackBoss) trackBoss.pause();
}

// Initialize audio on first user interaction
document.body.addEventListener('click', () => {
    if (!audioLoaded) {
        loadAudio();
        // If we are in menu (isPlaying is false), play menu music
        if (!isPlaying) {
            playMusic(trackMenu);
        }
    }
}, { once: true }); // Run only once

function startGame() {
    // Prevent duplicate loops!
    cancelAnimationFrame(gameLoopId);

    // Load audio on first interaction (if not loaded)
    loadAudio();

    // Ensure player skin is up to date
    updateMenuAvatar();

    // SETUP LOCATION
    const loc = locationsData[selectedLocKey];

    // 1. Set Boss Image (Center base)
    const centerBase = document.getElementById('center-base');
    // Hide center base if no boss image
    if (loc.bossImg) {
        centerBase.style.backgroundImage = `url('${loc.bossImg}')`;
        centerBase.style.display = 'block';

        // Custom size for oval bosses
        if (loc.centerWidth && loc.centerHeight) {
            centerBase.style.width = loc.centerWidth + 'px';
            centerBase.style.height = loc.centerHeight + 'px';
            centerBase.style.borderRadius = '50%'; // Keep huge radius for oval
        } else {
            centerBase.style.width = '100px';
            centerBase.style.height = '100px';
        }

        // Border logic: White border only for 'liga', others clean
        if (loc.id === 'liga') {
            centerBase.style.border = '3px solid #ffffff';
            centerBase.style.boxShadow = '0 0 20px rgba(255, 255, 255, 0.3)';
        } else {
            centerBase.style.border = 'none';
            centerBase.style.boxShadow = 'none';
        }
    } else {
        centerBase.style.display = 'none';
    }

    // 2. Set Background Image (Game Mode)
    if (loc.bgImg) {
        gameContainer.style.backgroundImage = `url('${loc.bgImg}')`;
        gameContainer.style.backgroundSize = 'cover';
        gameContainer.style.backgroundPosition = 'center';
    } else {
        gameContainer.style.backgroundImage = 'none';
        gameContainer.style.backgroundColor = '#000';
    }

    // 3. Set Music Track
    // We update track1 to point to the selected location's track
    if (track1) {
        track1.pause();
        track1 = new Audio(loc.trackUrl);
        track1.loop = true;
        track1.volume = 0.5;
    } else {
        track1 = new Audio(loc.trackUrl);
        track1.loop = true;
        track1.volume = 0.5;
    }

    isPlaying = true;


    isPlaying = true;
    if (!isBonusRound && score === 0) { // Only reset score if new game
        score = 0;
    }
    // If bonus round or returning, we keep score. But startGame usually resets score=0.
    // Let's modify logic: if we call startGame() normally it resets.  
    // We need to differentiate 'restart level' vs 'new game'.
    // Actually, startGame is called by 'Play' button.
    // We will control score reset manually there or pass arg.
    // For now, let's just NOT reset score if isBonusRound is true OR simply check arguments?
    // JavaScript arguments are not strictly typed.
    // Let's use a global flag or check caller? 
    // Simplest: Check if (arguments[0] !== true) score = 0;

    // FIX:
    if (arguments[0] !== true) {
        score = 0;
    }

    scoreEl.innerText = score;
    angle = -Math.PI / 2; // Start at top
    direction = 1; // Default clockwise

    // Reset Levels (Only if NOT resuming/bonus transition)
    if (arguments[0] !== true) {
        currentLevel = 1;
        const speedMult = loc.speedMultiplier || 1;
        currentBulletSpeed = 2.0 * speedMult;
        currentSpawnRate = 1200 / speedMult; // Base rate
        timeScale = 1.0; // Reset time scale
        mysteryBoxSpawnedInGame = false; // Reset mystery box for new game
    }

    // Update Orbit Visual
    const orbitPath = document.getElementById('orbit-path');
    const sx = loc.scaleX || 1;
    const sy = loc.scaleY || 1;
    if (orbitPath) {
        orbitPath.style.transform = `translate(-50%, -50%) scale(${sx}, ${sy})`;
    }

    // Clear old entities
    bullets.forEach(b => b.el.remove());
    coins.forEach(c => c.el.remove());
    bullets = [];
    coins = [];

    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    // gameContainer.classList.remove('night-mode'); // REMOVED - handled by location logic above

    // Show player and game balance
    player.classList.remove('hidden');
    balanceEl.classList.remove('hidden');

    // Hide Menu Video (show game background)
    if (bgVideo) bgVideo.style.display = 'none';

    // Start Music
    // track2.pause(); track2.currentTime = 0;
    playMusic(track1);

    // Spawn loops
    clearInterval(bulletInterval);
    clearInterval(coinInterval);

    bulletInterval = setInterval(spawnBullet, currentSpawnRate);
    // coinInterval = setInterval(spawnCoin, COIN_SPAWN_RATE); // Removed

    spawnCoinsCircle(); // Spawn all coins at start

    gameLoopId = requestAnimationFrame(gameLoop);
}

function updateLevel() {
    currentLevel++;

    // Increase difficulty
    // Increase difficulty More Slowly for longer sessions (Corsairs style)
    // Instead of hard stat bumps, we increase timeScale slightly
    timeScale += 0.02; // +2% speed per level

    // Also bump stats very gently
    currentBulletSpeed += 0.05;
    if (currentSpawnRate > 400) {
        currentSpawnRate -= 20;
    }

    // Restart spawner with new rate (adjusted by timeScale)
    clearInterval(bulletInterval);
    // Real rate = BaseRate / timeScale
    bulletInterval = setInterval(spawnBullet, currentSpawnRate / timeScale);

    // Optional: Visual feedback for level up could be added here
    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
}



function updatePlayerPosition() {
    // Continuously move in current direction
    angle += PLAYER_SPEED * direction;

    // Calculate position
    const loc = locationsData[selectedLocKey];
    const sx = loc.scaleX || 1;
    const sy = loc.scaleY || 1;
    const x = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
    const y = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;

    player.style.left = `${x}px`;
    player.style.top = `${y}px`;

    // Rotate head to face movement direction
    // If direction is 1 (CW), angle+90 is tangent
    // If direction is -1 (CCW), angle-90 is tangent
    let rotationDeg = (angle * 180 / Math.PI);

    if (direction === 1) {
        rotationDeg += 90;
    } else {
        rotationDeg -= 90;
    }

    player.style.transform = `translate(-50%, -50%) rotate(${rotationDeg}deg)`;
}

function spawnBullet() {
    if (!isPlaying) return;
    const bullet = document.createElement('div');
    bullet.classList.add('bullet');

    // Check Bullet Type
    const loc = locationsData[selectedLocKey];
    if (loc) {
        if (loc.bulletType === 'snowflake') bullet.classList.add('snowflake');
        if (loc.bulletType === 'fireball') bullet.classList.add('fireball');
    }

    gameContainer.appendChild(bullet);

    // Determine bullet angle
    let bulletAngle;
    if (selectedLocKey === 'fun_time') {
        // Predictive Aiming logic to catch AFK players
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;

        // Estimate travel time to player's current approximate radius
        // We use current player position distance as approximation for impact distance
        const playerR = Math.hypot(Math.cos(angle) * sx, Math.sin(angle) * sy) * ORBIT_RADIUS;
        const timeToImpact = playerR / currentBulletSpeed;

        // Predict player's future angle (Parametric)
        const futureAngle = angle + (PLAYER_SPEED * direction * timeToImpact);

        // Calculate actual Coordinates of that future position
        const predX = Math.cos(futureAngle) * ORBIT_RADIUS * sx;
        const predY = Math.sin(futureAngle) * ORBIT_RADIUS * sy;

        // Aim at the predicted coordinate
        bulletAngle = Math.atan2(predY, predX);
    } else {
        // CORSAIRS-STYLE SMART AIMING ALGORITHM
        // 1. Direct Targeting (Punishes AFK/Stationary)
        // 2. Predictive Targeting (Punishes predictable movement)
        // 3. Random/Area Denial (Chaos)

        const r = Math.random();
        // Difficulty scaling: Higher levels = more targeted shots
        const aimChance = Math.min(0.3 + (currentLevel * 0.05), 0.8); // Cap at 80% aimed shots

        if (r < aimChance) {
            // TARGETED SHOT
            let targetType = Math.random();

            if (targetType < 0.5) {
                // TYPE A: DIRECT SHOT (At current player pos)
                // Adds a tiny random spread (-10deg to +10deg) so it's not impossible
                const spread = (Math.random() - 0.5) * 0.2;
                bulletAngle = angle + spread;
            } else {
                // TYPE B: PREDICTIVE SHOT (Where player is going)
                // Calculate lead time approx
                const distToPlayer = ORBIT_RADIUS;
                const bulletTravelTime = distToPlayer / (currentBulletSpeed * timeScale);
                const leadAngle = angle + (PLAYER_SPEED * direction * bulletTravelTime);
                const spread = (Math.random() - 0.5) * 0.1;
                bulletAngle = leadAngle + spread;
            }
        } else {
            // TYPE C: RANDOM SPREAD (Area Denial)
            bulletAngle = Math.random() * Math.PI * 2;
        }
    }

    // Apply rotation immediately if fireball (optimization: do once)
    if (bullet.classList.contains('fireball')) {
        bullet.style.transform = `translate(-50%, -50%) rotate(${bulletAngle}rad)`;
    }

    bullets.push({
        el: bullet,
        x: centerX,
        y: centerY,
        vx: Math.cos(bulletAngle) * currentBulletSpeed * timeScale,
        vy: Math.sin(bulletAngle) * currentBulletSpeed * timeScale
    });
}
// Enhanced Spawning Logic for Patterns
function spawnPattern() {
    // placeholder for simple usage, mostly handled in spawnBullet logic if we wanted. 
    // For now, let's just make spawnBullet smart.
}

const TOTAL_COINS = 24; // How many coins in the circle

function spawnCoinsCircle() {
    mysteryBoxAttempted = false; // Reset for new wave
    // Fill the orbit with coins evenly spaced
    for (let i = 0; i < TOTAL_COINS; i++) {
        const coin = document.createElement('div');
        coin.classList.add('coin');
        gameContainer.appendChild(coin);

        const coinAngle = (i / TOTAL_COINS) * Math.PI * 2;
        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const x = centerX + Math.cos(coinAngle) * ORBIT_RADIUS * sx;
        const y = centerY + Math.sin(coinAngle) * ORBIT_RADIUS * sy;

        coin.style.left = `${x}px`;
        coin.style.top = `${y}px`;

        coins.push({
            el: coin,
            x: x,
            y: y,
            angle: coinAngle,
            active: true
        });
    }
}
// We no longer need spawnCoin single function


function gameLoop() {
    if (!isPlaying) return;

    if (isBossBattle) {
        updateBossBattle();
        gameLoopId = requestAnimationFrame(gameLoop);
        return;
    }

    updatePlayerPosition();

    // Update Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx;
        b.y += b.vy;
        b.el.style.left = `${b.x}px`;
        b.el.style.top = `${b.y}px`;

        // Rotation is pre-calculated in spawnBullet for performance!
        // No per-frame transform updates needed.

        // Remove if off screen
        const dist = Math.hypot(b.x - centerX, b.y - centerY);
        if (dist > Math.max(window.innerWidth, window.innerHeight)) {
            b.el.remove();
            bullets.splice(i, 1);
            continue;
        }

        // Collsion with Player
        // Simple distance check since both are roughly circular/small
        // Recalculate player pos for collision (using current oval logic)
        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
        const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;
        const distToPlayer = Math.hypot(b.x - playerX, b.y - playerY);

        if (distToPlayer < 30) { // Hit radius
            gameOver();
            return;
        }
    }

    // Check Coins
    let coinsActive = 0;
    for (let i = 0; i < coins.length; i++) {
        const c = coins[i];
        if (!c.active) continue;

        coinsActive++;

        // Check collision
        // Recalculate player pos (optimization: could do once per frame but this is fine)
        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
        const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;
        const distToPlayer = Math.hypot(c.x - playerX, c.y - playerY);

        if (distToPlayer < 40) { // Pickup
            c.active = false;
            c.el.style.opacity = '0'; // Hide instead of remove to keep array stable until reset
            c.el.style.transform = 'translate(-50%, -50%) scale(1.5)';

            score += 1 * (isBonusRound ? 5 : 1);
            totalBalance += 1 * (isBonusRound ? 5 : 1);
            scoreEl.innerText = score;
            balanceEl.innerText = `💰 ${totalBalance}`;
            if (tgUser) localStorage.setItem(`platinaBalance_${tgUser.id}`, totalBalance);
            if (tg.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
        }
    }

    // Mid-Wave Mystery Box Check
    // Spawn when few coins left (5-8)
    if (coinsActive > 0 && coinsActive <= 8 && !mysteryBoxAttempted && !isBonusRound && !mysteryBox) {
        mysteryBoxAttempted = true; // Mark this wave as "checked" so we don't spam checks

        // Only actually try to spawn if conditions are met
        if (currentLevel >= 7 && !mysteryBoxSpawnedInGame) {
            if (Math.random() < 0.15) { // 15% Chance
                spawnMysteryBox();
            }
        }
    }

    // Level Complete / Respawn Coins
    if (coinsActive === 0 && coins.length > 0) {
        // Clear old coins completely
        coins.forEach(c => c.el.remove());
        coins = [];

        // Bonus points - REMOVED per request
        // score += 50;
        // totalBalance += 50;
        scoreEl.innerText = score;
        balanceEl.innerText = `💰 ${totalBalance}`;
        if (tgUser) localStorage.setItem(`platinaBalance_${tgUser.id}`, totalBalance);

        // Check Boss Trigger
        if (score >= 1000 && !bossBattleOccurred && !isBonusRound) {
            startBossBattle();
            return; // Switch mode
        }

        // Background change check REMOVED (Legacy Level 2 logic)
        // Now handled by selected Location
        /*
        if (score >= 500) {
            gameContainer.classList.add('night-mode');
            // ...
        } */

        // Limit max speed to avoid glitched physics
        if (currentBulletSpeed > 15) currentBulletSpeed = 15;
        if (currentSpawnRate < 200) currentSpawnRate = 200;

        updateLevel(); // Ramp up difficulty

        // Clear mystery box if player finished level without picking it
        if (mysteryBox) {
            mysteryBox.el.remove();
            mysteryBox = null;
        }

        spawnCoinsCircle();
    }

    // Check Mystery Box Collision
    if (mysteryBox) {
        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
        const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;

        const dist = Math.hypot(mysteryBox.x - playerX, mysteryBox.y - playerY);
        if (dist < 40) {
            enterBonusRound();
            return; // Stop this loop instance, startGame called a new one!
        }
    }

    gameLoopId = requestAnimationFrame(gameLoop);
}

function spawnMysteryBox() {
    if (mysteryBox) mysteryBox.el.remove();

    mysteryBoxSpawnedInGame = true; // Mark as used for this game session


    // Position: Behind the player (approx 45 degrees back)
    // We check where player WAS or simply put it relative to current angle but backwards
    const spawnAngle = angle - (direction * Math.PI / 4);

    const loc = locationsData[selectedLocKey];
    const sx = loc.scaleX || 1;
    const sy = loc.scaleY || 1;

    const x = centerX + Math.cos(spawnAngle) * ORBIT_RADIUS * sx;
    const y = centerY + Math.sin(spawnAngle) * ORBIT_RADIUS * sy;

    const el = document.createElement('div');
    el.className = 'mystery-box';
    el.innerText = '?';
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    // Match orbit styling visually
    // el.style.transform = `translate(-50%, -50%) scale(${sx}, ${sy})`; // Scale handled in CSS animation, might conflict. Just pos.

    gameContainer.appendChild(el);
    mysteryBox = { el, x, y };
}

function enterBonusRound() {
    if (isBonusRound) return;
    if (mysteryBox) {
        mysteryBox.el.remove();
        mysteryBox = null;
    }

    isBonusRound = true;

    // Save State
    savedState = {
        loc: selectedLocKey,
        level: currentLevel,
        speed: currentBulletSpeed,
        rate: currentSpawnRate,
        score: score, // score persists but we might need it for logic? No.
        bullets: [...bullets] // Actually we clear bullets anyway
    };

    // Pick Random Location (Excluding current)
    // Pick Random Location (Excluding current AND 'fun_time' because it's too hard for bonus)
    const keys = Object.keys(locationsData).filter(key => key !== selectedLocKey && key !== 'fun_time');
    const randomKey = keys[Math.floor(Math.random() * keys.length)];
    selectedLocKey = randomKey;

    // Apply Bonus Modifiers
    // RECALCULATE speed for the NEW location to avoid "insane" inherited speeds
    // If we came from a Hard map (Speed 3.0) to Easy map (Speed 2.0), 3.0 would be too fast.
    const newLoc = locationsData[selectedLocKey];
    const newMult = newLoc.speedMultiplier || 1;

    // Calculate appropriate base speed for this level on this map
    let newBaseSpeed = (2.0 * newMult) + ((currentLevel - 1) * 0.1);

    // Apply Bonus Modifiers (10% faster than normal for this map/level)
    currentBulletSpeed = newBaseSpeed * 1.1;

    // Calculate Spawn Rate
    let newBaseRate = 1200 / newMult;
    let rateDecrease = (currentLevel - 1) * 50;
    currentSpawnRate = (newBaseRate - rateDecrease) * 0.9;

    if (currentSpawnRate < 200) currentSpawnRate = 200;

    // Visuals & Setup
    startGame(true); // restart with new loc, passing 'keepScore' flag implicitly by not resetting score var which is global

    // Notify user
    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
    // Maybe an overlay or flash?

    // Set Timeout 30s
    bonusTimeout = setTimeout(() => {
        exitBonusRound();
    }, 30000);
}

function exitBonusRound() {
    if (!isBonusRound) return;
    if (bonusTimeout) clearTimeout(bonusTimeout);

    isBonusRound = false;

    // Restore
    if (savedState) {
        selectedLocKey = savedState.loc;
        currentLevel = savedState.level;
        currentBulletSpeed = savedState.speed;
        currentSpawnRate = savedState.rate;
    } else {
        // Fallback if something went wrong
        currentBulletSpeed = 2;
        currentSpawnRate = 1200;
    }

    // Safety Clamp
    if (currentBulletSpeed > 10) currentBulletSpeed = 10;
    if (currentSpawnRate < 300) currentSpawnRate = 300;

    startGame(true); // Restart back at old location

    // No multipliers anymore
}

// --- BOSS BATTLE LOGIC ---
const bossHud = document.getElementById('boss-hud');
const bossControls = document.getElementById('boss-controls');
const bossEntity = document.getElementById('boss-entity');
const bossHpFill = document.getElementById('boss-hp-fill');

// Make globally accessible for HTML button
window.startBossBattle = startBossBattle;

let playerImmunityUntil = 0; // State variable

function startBossBattle() {
    console.log("Starting Boss Battle via JS...");
    isBossBattle = true;
    bossBattleOccurred = true;
    isPlaying = true; // FORCE GAME STATE

    // Give 2 seconds immunity at start
    playerImmunityUntil = Date.now() + 2000;


    // Ensure Loop is running for updates
    cancelAnimationFrame(gameLoopId);
    gameLoopId = requestAnimationFrame(gameLoop);

    // Ensure Player is visible/active
    if (player) {
        player.classList.remove('hidden');
        // Reset rotation to ensure it's not crazy
        player.style.transform = 'translate(-50%, -50%) rotate(0deg)';
    }

    // Hide Menu UI (CRITICAL FIX)
    if (startScreen) startScreen.classList.add('hidden');
    if (gameOverScreen) gameOverScreen.classList.add('hidden');
    if (balanceEl) balanceEl.classList.remove('hidden');

    // 1. Music - Force New Instance
    try {
        if (track1) { track1.pause(); track1.currentTime = 0; }
        // Create fresh audio to bypass any previous loading issues
        const bossMusic = new Audio('bossfight.mp3');
        bossMusic.loop = true;
        bossMusic.volume = 0.6;
        bossMusic.play().catch(e => console.error("Music play fail", e));
        trackBoss = bossMusic; // update global ref
    } catch (e) { console.error("Music init error", e); }

    // Hide Orbit Path (User Request)
    const orbitPath = document.getElementById('orbit-path');
    if (orbitPath) orbitPath.style.display = 'none';

    // BOSS VIDEO BACKGROUND
    // Ensure video is visible and playing the boss loop
    if (bgVideo) {
        bgVideo.style.display = 'block';
        bgVideo.src = 'bossfon_opt.mp4';
        bgVideo.loop = true;
        bgVideo.muted = true; // Still muted usually, boss music is separate audio
        bgVideo.play().catch(e => console.log("Bg video play fail", e));
    }
    gameContainer.style.backgroundImage = 'none'; // Clear any static BG

    // Stop Menu Music & others
    stopMusic(); // Helpers to stop everything first

    // ... (Music Start Logic handled below) ...
    if (trackBoss) {
        trackBoss.currentTime = 0;
        trackBoss.play().catch(e => console.error("Boss music play error:", e));
    }

    bossHP = 100;
    bossMaxHP = 100;

    // ... (rest is same)

    bullets.forEach(b => b.el.remove());
    bullets = [];
    coins.forEach(c => c.el.remove());
    coins = [];
    bossBullets.forEach(b => b.el.remove()); // Fix: Clear previous boss bullets
    bossBullets = [];
    playerProjectiles.forEach(p => p.el.remove()); // Fix: Clear previous player shots
    playerProjectiles = [];

    // Reset Inputs
    keyLeft = false;
    keyRight = false;
    joystickActive = false;
    joystickDeltaX = 0;

    if (mysteryBox) { mysteryBox.el.remove(); mysteryBox = null; }

    clearInterval(bulletInterval);

    // UI Mode Switch
    const ui = document.getElementById('ui-layer');
    if (ui) ui.classList.add('boss-mode');

    // Lazy query to ensure existence
    const bhud = document.getElementById('boss-hud');
    if (bhud) bhud.classList.remove('hidden');

    // Force pointer events
    const bctrl = document.getElementById('boss-controls');
    if (bctrl) {
        bctrl.classList.remove('hidden');
        bctrl.style.pointerEvents = 'auto';
    }

    // Hide center base
    const centerBase = document.getElementById('center-base');
    if (centerBase) centerBase.style.display = 'none';

    // Boss Position (Top Center)
    const bossImg = document.getElementById('boss-entity');
    if (bossImg) {
        bossImg.style.display = 'block';
        bossImg.style.position = 'absolute';
        bossImg.style.top = '80px';
        bossImg.style.left = '50%';
        bossImg.style.transform = 'translate(-50%, 0)';
    }
    bossX = centerX;
    bossY = 100;

    // Player Position (Just above buttons)
    playerBossX = centerX;
    playerBossY = window.innerHeight - 220;

    // Reset standard player visual
    if (player) {
        player.classList.remove('hidden');
        player.style.transform = 'translate(-50%, -50%) rotate(0deg)';
        player.style.left = playerBossX + 'px';
        player.style.top = playerBossY + 'px';
    }

    // Enable standard controls & Bind Events (Robust Binding)
    const fireBtn = document.getElementById('boss-fire-btn');
    if (fireBtn) {
        fireBtn.style.display = 'flex';
        // Cleanup old and bind new (DOM0)
        fireBtn.ontouchstart = (e) => { e.preventDefault(); firePlayerProjectile(); };
        fireBtn.onmousedown = (e) => { e.preventDefault(); firePlayerProjectile(); };
        fireBtn.onclick = (e) => { e.preventDefault(); firePlayerProjectile(); };
    }

    // Joystick Binding (Mouse + Touch)
    const joyZone = document.getElementById('joystick-zone');
    const joyKnob = document.getElementById('joystick-knob');
    if (joyZone && joyKnob) {
        let jStartX = 0;

        const handleStart = (clientX) => {
            joystickActive = true;
            jStartX = clientX;
            joyKnob.style.transition = 'none';
        };

        const handleMove = (clientX) => {
            if (!joystickActive) return;
            const diff = clientX - jStartX;
            // Logic Output (-1 to 1)
            joystickDeltaX = diff / 40;
            if (joystickDeltaX > 1) joystickDeltaX = 1;
            if (joystickDeltaX < -1) joystickDeltaX = -1;

            // Visual Limit (40px)
            const visualDelta = Math.max(-40, Math.min(40, diff));
            joyKnob.style.transform = `translate(calc(-50% + ${visualDelta}px), -50%)`;
        };

        const handleEnd = () => {
            joystickActive = false;
            joystickDeltaX = 0;
            joyKnob.style.transition = 'transform 0.1s';
            joyKnob.style.transform = `translate(-50%, -50%)`;
        };

        // Touch
        joyZone.ontouchstart = (e) => { e.preventDefault(); handleStart(e.touches[0].clientX); };
        joyZone.ontouchmove = (e) => { e.preventDefault(); handleMove(e.touches[0].clientX); };
        joyZone.ontouchend = (e) => { e.preventDefault(); handleEnd(); };

        // Mouse (PC Support)
        joyZone.onmousedown = (e) => { e.preventDefault(); handleStart(e.clientX); };
        // Attach move/up to window to handle dragging out of zone
        window.onmousemove = (e) => { if (joystickActive) { e.preventDefault(); handleMove(e.clientX); } };
        window.onmouseup = (e) => { if (joystickActive) { e.preventDefault(); handleEnd(); } };
    }

    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('warning');

    console.log("Starting Boss Battle (Mouse+Touch Fixed)...");
}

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
