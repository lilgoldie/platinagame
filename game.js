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

    // Responsive Orbit Radius:
    // Mobile (portrait) needs to be careful not to be too wide.
    const minDim = Math.min(window.innerWidth, window.innerHeight);
    let scaleFactor = 0.35; // Default PC

    if (window.innerWidth < 768) {
        scaleFactor = 0.30; // Smaller on mobile (30% of screen width approx)
    }

    ORBIT_RADIUS = Math.max(80, minDim * scaleFactor);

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
let coins = [];
let mysteryBox = null;
let isBonusRound = false;
let savedState = null;
let bonusTimeout = null;
let mysteryBoxAttempted = false;
let mysteryBoxSpawnedInGame = false;
let lastBulletPlayerAngle = 0; // Anti-Camp tracking

// BOSS STATE
let isBossBattle = false;
let bossBattleOccurred = false;
let bossHP = 100;
let bossMaxHP = 100;
let bossX = 0;
let bossY = 80;
let bossDirection = 1;
let bossBullets = [];
let playerProjectiles = [];
let lastBossShot = 0;
let lastPlayerShot = 0;
let playerBossX = 0;
let playerBossY = 0;
let keyLeft = false;
let keyRight = false;
let joystickActive = false;
let joystickDeltaX = 0;

let gameLoopId;
let bulletInterval;
let coinInterval;

// LOCATIONS DATA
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
        trackUrl: 'santa.mp3',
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
        bgImg: '',
        bulletType: 'fireball',
        centerWidth: 200,
        centerHeight: 280,
        scaleX: 1.1,
        scaleY: 1.5,
        speedMultiplier: 1.5
    }
};

// SKINS DATA
const skinsData = [
    { id: 'skin_default', name: 'Basic', price: 0, img: '1769085933769.png' },
    { id: 'skin_goblin', name: 'Goblin', price: 100000, img: 'skin_goblin.png' },
    { id: 'skin_cyborg', name: 'Cyborg', price: 200000, img: 'cyborg.png' },
    { id: 'skin_neo', name: 'Neo', price: 1000000, img: 'skin_neo.png' }
];

// INVENTORY STATE
const userSuffix = tgUser ? `_${tgUser.id}` : '';
const KEY_INVENTORY = `platinaPurchasedLocs${userSuffix}`;
const KEY_SELECTED_LOC = `platinaSelectedLoc${userSuffix}`;
const KEY_SELECTED_SKIN = `platinaSelectedSkin${userSuffix}`;

let purchasedLocs = JSON.parse(localStorage.getItem(KEY_INVENTORY)) || ['liga', 'skin_default'];
let selectedLocKey = localStorage.getItem(KEY_SELECTED_LOC) || 'liga';
let selectedSkinKey = localStorage.getItem(KEY_SELECTED_SKIN) || 'skin_default';

// Ensure default items
if (!purchasedLocs.includes('liga')) purchasedLocs.push('liga');
if (!purchasedLocs.includes('skin_default')) purchasedLocs.push('skin_default');

// Game Params
let currentBulletSpeed = BULLET_SPEED;
let currentSpawnRate = BULLET_SPAWN_RATE;
let currentLevel = 1;

// UI ELEMENTS
const locationsBtn = document.getElementById('locations-btn');
const skinsBtn = document.getElementById('skins-btn');
const locationsScreen = document.getElementById('locations-screen');
const skinsScreen = document.getElementById('skins-screen');
const locationsList = document.getElementById('locations-list');
const backToMenuBtn = document.getElementById('back-to-menu-btn');
const locBalanceEl = document.getElementById('loc-balance');
const skinBalanceEl = document.getElementById('skin-balance');
const currentSkinCard = document.getElementById('current-skin-card');
const prevSkinBtn = document.getElementById('prev-skin-btn');
const nextSkinBtn = document.getElementById('next-skin-btn');

let currentSkinIndex = 0;

// UI FUNCTIONS
function updateMenuAvatar() {
    const avatar = document.getElementById('menu-avatar');
    if (avatar) {
        const skin = skinsData.find(s => s.id === selectedSkinKey) || skinsData[0];
        avatar.src = skin.img;
        if (player) player.style.backgroundImage = `url('${skin.img}')`;
    }
}
// Initial call
updateMenuAvatar();

// LOCATIONS MENU
if (locationsBtn) {
    locationsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        renderLocations();
        if (locBalanceEl) locBalanceEl.innerText = `💰 ${totalBalance}`;
        startScreen.classList.add('hidden');
        locationsScreen.classList.remove('hidden');
    });
}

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

        card.innerHTML = `
            <img src="${loc.bossImg}" class="location-icon" alt="${loc.name}">
            <div class="loc-info">
                <div class="loc-name">${loc.name}</div>
                ${priceHtml}
            </div>
            ${btnHtml}
        `;
        if (isPurchased && !isSelected) {
            card.onclick = () => window.selectLocation(loc.id);
        }
        locationsList.appendChild(card);
    });
}

// Global window functions for HTML callbacks
window.selectLocation = (id) => {
    selectedLocKey = id;
    localStorage.setItem(KEY_SELECTED_LOC, id);
    if (tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    renderLocations();
};

window.buyLocation = (id) => {
    const loc = locationsData[id];
    if (totalBalance >= loc.price) {
        totalBalance -= loc.price;
        purchasedLocs.push(id);
        localStorage.setItem(`platinaBalance${userSuffix}`, totalBalance);
        localStorage.setItem(KEY_INVENTORY, JSON.stringify(purchasedLocs));
        totalBalanceEl.innerText = totalBalance;
        balanceEl.innerText = `💰 ${totalBalance}`;
        if (locBalanceEl) locBalanceEl.innerText = `💰 ${totalBalance}`;
        saveProgress();
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
        window.selectLocation(id);
    } else {
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
        alert(`Need ${loc.price}$!`);
    }
};

if (backToMenuBtn) {
    backToMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        locationsScreen.classList.add('hidden');
        startScreen.classList.remove('hidden');
    });
}

window.closeLocationsMenu = () => {
    locationsScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
};


// SKINS MENU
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

window.selectSkin = (id) => {
    selectedSkinKey = id;
    localStorage.setItem(KEY_SELECTED_SKIN, id);
    if (tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    updateMenuAvatar();
    renderSkinCard();
};

window.buySkin = (id) => {
    const skin = skinsData.find(s => s.id === id);
    if (totalBalance >= skin.price) {
        totalBalance -= skin.price;
        purchasedLocs.push(id);
        if (tgUser) localStorage.setItem(`platinaBalance_${tgUser.id}`, totalBalance);
        localStorage.setItem(KEY_INVENTORY, JSON.stringify(purchasedLocs));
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

window.closeSkinsMenu = () => {
    skinsScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
};

// CONTROLS LISTENER
let direction = 1;
const playBtn = document.getElementById('play-btn');
playBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startGame();
});

const joystickZone = document.getElementById('joystick-zone');
const joystickKnob = document.getElementById('joystick-knob');
const bossFireBtn = document.getElementById('boss-fire-btn');

document.addEventListener('touchstart', (e) => {
    // Only toggle direction if NOT touching controls
    if (e.target.closest('#boss-controls')) return;
    if (e.target.closest('.location-card')) return;
    if (e.target.closest('.skin-card')) return;
    if (e.target.closest('button')) return;

    // Toggle
    if (isPlaying && !isBossBattle) {
        if (e.type === 'touchstart') e.preventDefault();
        direction *= -1;
    }
}, { passive: false });

document.addEventListener('mousedown', (e) => {
    if (e.target.closest('#boss-controls')) return;
    if (e.target.closest('.location-card')) return;
    if (e.target.closest('button')) return;

    if (isPlaying && !isBossBattle) {
        direction *= -1;
    }
});

document.addEventListener('keydown', (e) => {
    if (isBossBattle) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keyLeft = true;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keyRight = true;
        if (e.code === 'Space') firePlayerProjectile();
    } else {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
            if (isPlaying) direction *= -1;
        }
    }
});

document.addEventListener('keyup', (e) => {
    if (isBossBattle) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keyLeft = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keyRight = false;
    }
});

// Joystick Logic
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
    const cX = rect.left + rect.width / 2;
    const maxDist = rect.width / 2 - 20;

    let delta = clientX - cX;
    if (delta > maxDist) delta = maxDist;
    if (delta < -maxDist) delta = -maxDist;

    joystickKnob.style.transform = `translate(calc(-50% + ${delta}px), -50%)`;
    joystickDeltaX = delta / maxDist;
}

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
// Restart/Menu listeners
restartBtn.addEventListener('click', (e) => { e.stopPropagation(); startGame(); });
menuBtn.addEventListener('click', (e) => { e.stopPropagation(); returnToMenu(); });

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
        bossHP = 100; // Reset boss HP too
    }

    // SETUP LOCATION
    const loc = locationsData[selectedLocKey];

    // 1. Set Boss Image (Center base)
    const centerBase = document.getElementById('center-base');
    if (centerBase) {
        if (loc.bossImg) {
            centerBase.style.backgroundImage = `url('${loc.bossImg}')`;
            centerBase.style.display = 'block';

            // Custom size for oval bosses
            if (loc.centerWidth && loc.centerHeight) {
                centerBase.style.width = loc.centerWidth + 'px';
                centerBase.style.height = loc.centerHeight + 'px';
                centerBase.style.borderRadius = '50%';
            } else {
                centerBase.style.width = '100px';
                centerBase.style.height = '100px';
                centerBase.style.borderRadius = '50%';
            }

            // Border logic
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
    }

    // 2. Set Background Image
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

    // Score Reset Logic
    if (arguments[0] !== true) {
        score = 0;
    }

    scoreEl.innerText = score;
    angle = -Math.PI / 2; // Start at top
    direction = 1;

    // Reset Levels (Only if NOT resuming/bonus transition)
    if (arguments[0] !== true) {
        currentLevel = 1;
        const speedMult = loc.speedMultiplier || 1;
        currentBulletSpeed = 2.0 * speedMult;
        currentSpawnRate = 1200 / speedMult;
        timeScale = 1.0;
        mysteryBoxSpawnedInGame = false;
        lastBulletPlayerAngle = 0; // Reset anti-camp
    }

    // Update Orbit Visual
    const orbitPath = document.getElementById('orbit-path');
    const sx = loc.scaleX || 1;
    const sy = loc.scaleY || 1;
    if (orbitPath) {
        orbitPath.style.transform = `translate(-50%, -50%) scale(${sx}, ${sy})`;
        orbitPath.style.display = 'block'; // Ensure visible (might be hidden by boss)
    }

    // Clear old entities
    bullets.forEach(b => b.el.remove());
    coins.forEach(c => c.el.remove());
    bullets = [];
    coins = [];
    // Clear mystery box
    if (mysteryBox) { mysteryBox.el.remove(); mysteryBox = null; }

    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');

    player.classList.remove('hidden');
    balanceEl.classList.remove('hidden');

    // Hide Menu Video (show game background)
    if (bgVideo) bgVideo.style.display = 'none';

    // Start Music
    playMusic(track1);

    // Spawn loops
    clearInterval(bulletInterval);
    clearInterval(coinInterval);

    bulletInterval = setInterval(spawnBullet, currentSpawnRate);
    spawnCoinsCircle();

    gameLoopId = requestAnimationFrame(gameLoop);
}

function updateLevel() {
    currentLevel++;
    timeScale += 0.02;
    currentBulletSpeed += 0.05;
    if (currentSpawnRate > 400) {
        currentSpawnRate -= 20;
    }
    clearInterval(bulletInterval);
    bulletInterval = setInterval(spawnBullet, currentSpawnRate / timeScale);
    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
}

function updatePlayerPosition() {
    angle += PLAYER_SPEED * direction;

    const loc = locationsData[selectedLocKey];
    const sx = loc.scaleX || 1;
    const sy = loc.scaleY || 1;
    const x = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
    const y = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;

    player.style.left = `${x}px`;
    player.style.top = `${y}px`;

    let rotationDeg = (angle * 180 / Math.PI);
    if (direction === 1) rotationDeg += 90;
    else rotationDeg -= 90;

    player.style.transform = `translate(-50%, -50%) rotate(${rotationDeg}deg)`;
}

function spawnBullet() {
    if (!isPlaying) return;
    const bullet = document.createElement('div');
    bullet.classList.add('bullet');

    const loc = locationsData[selectedLocKey];
    if (loc) {
        if (loc.bulletType === 'snowflake') bullet.classList.add('snowflake');
        if (loc.bulletType === 'fireball') bullet.classList.add('fireball');
    }

    gameContainer.appendChild(bullet);

    let bulletAngle;
    if (selectedLocKey === 'fun_time') {
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;

        if (Math.random() < 0.6) {
            // 60% Predictive
            const playerR = Math.hypot(Math.cos(angle) * sx, Math.sin(angle) * sy) * ORBIT_RADIUS;
            const timeToImpact = playerR / currentBulletSpeed;
            const fuzzyTime = timeToImpact * (0.9 + Math.random() * 0.2);

            const futureAngle = angle + (PLAYER_SPEED * direction * fuzzyTime);
            const predX = Math.cos(futureAngle) * ORBIT_RADIUS * sx;
            const predY = Math.sin(futureAngle) * ORBIT_RADIUS * sy;
            bulletAngle = Math.atan2(predY, predX);
        } else {
            // 40% Direct Shot
            // Target center (which effectively crosses orbit)
            bulletAngle = angle + (Math.random() - 0.5) * 0.3;
        }
    } else {
        // ANTI-CAMP CHECK
        const angleDiff = Math.abs(angle - lastBulletPlayerAngle);
        lastBulletPlayerAngle = angle;

        // If player acts stationary (stuttering in same spot)
        if (angleDiff < 0.3) { // 0.3 rad ~ 17 degrees
            // Force direct shot
            const spread = (Math.random() - 0.5) * 0.05;
            bulletAngle = angle + spread;
            console.log("Anti-Camp Direct Shot");
        } else {
            // Standard Logic
            const r = Math.random();
            const aimChance = Math.min(0.3 + (currentLevel * 0.05), 0.8);
            if (r < aimChance) {
                if (Math.random() < 0.5) {
                    // Direct
                    const spread = (Math.random() - 0.5) * 0.2;
                    bulletAngle = angle + spread;
                } else {
                    // Predictive
                    const distToPlayer = ORBIT_RADIUS;
                    const bulletSpeedPixels = currentBulletSpeed * timeScale;
                    const bulletTravelTime = distToPlayer / bulletSpeedPixels;
                    const leadAngle = angle + (PLAYER_SPEED * direction * bulletTravelTime);
                    const spread = (Math.random() - 0.5) * 0.1;
                    bulletAngle = leadAngle + spread;
                }
            } else {
                // Random
                bulletAngle = Math.random() * Math.PI * 2;
            }
        }
    }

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

function spawnCoinsCircle() {
    mysteryBoxAttempted = false;
    const TOTAL_COINS = 24;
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

        const dist = Math.hypot(b.x - centerX, b.y - centerY);
        if (dist > Math.max(window.innerWidth, window.innerHeight)) {
            b.el.remove();
            bullets.splice(i, 1);
            continue;
        }

        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
        const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;
        const distToPlayer = Math.hypot(b.x - playerX, b.y - playerY);

        if (distToPlayer < 30) {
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

        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
        const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;
        const distToPlayer = Math.hypot(c.x - playerX, c.y - playerY);

        if (distToPlayer < 40) {
            c.active = false;
            c.el.style.opacity = '0';
            c.el.style.transform = 'translate(-50%, -50%) scale(1.5)';
            score += 1 * (isBonusRound ? 5 : 1);
            totalBalance += 1 * (isBonusRound ? 5 : 1);
            scoreEl.innerText = score;
            balanceEl.innerText = `💰 ${totalBalance}`;
            if (tgUser) localStorage.setItem(`platinaBalance_${tgUser.id}`, totalBalance);
            if (tg.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
        }
    }

    // Spawn Mystery Box
    if (coinsActive > 0 && coinsActive <= 8 && !mysteryBoxAttempted && !isBonusRound && !mysteryBox) {
        mysteryBoxAttempted = true;
        if (currentLevel >= 7 && !mysteryBoxSpawnedInGame) {
            if (Math.random() < 0.15) {
                spawnMysteryBox();
            }
        }
    }

    // Level Complete
    if (coinsActive === 0 && coins.length > 0) {
        coins.forEach(c => c.el.remove());
        coins = [];
        scoreEl.innerText = score;

        // BOSS TRIGGER
        if (score >= 1000 && !bossBattleOccurred && !isBonusRound) {
            startBossBattle();
            return;
        }

        if (currentBulletSpeed > 15) currentBulletSpeed = 15;
        if (currentSpawnRate < 200) currentSpawnRate = 200;
        updateLevel();
        if (mysteryBox) { mysteryBox.el.remove(); mysteryBox = null; }
        spawnCoinsCircle();
    }

    // Check Mystery Box
    if (mysteryBox) {
        const loc = locationsData[selectedLocKey];
        const sx = loc.scaleX || 1;
        const sy = loc.scaleY || 1;
        const playerX = centerX + Math.cos(angle) * ORBIT_RADIUS * sx;
        const playerY = centerY + Math.sin(angle) * ORBIT_RADIUS * sy;
        const dist = Math.hypot(mysteryBox.x - playerX, mysteryBox.y - playerY);
        if (dist < 40) {
            enterBonusRound();
            return;
        }
    }

    gameLoopId = requestAnimationFrame(gameLoop);
}

function spawnMysteryBox() {
    if (mysteryBox) mysteryBox.el.remove();
    mysteryBoxSpawnedInGame = true;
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
    gameContainer.appendChild(el);
    mysteryBox = { el, x, y };
}

function enterBonusRound() {
    if (isBonusRound) return;
    if (mysteryBox) { mysteryBox.el.remove(); mysteryBox = null; }
    isBonusRound = true;
    savedState = {
        loc: selectedLocKey,
        level: currentLevel,
        speed: currentBulletSpeed,
        rate: currentSpawnRate,
        score: score,
        bullets: [...bullets]
    };
    const keys = Object.keys(locationsData).filter(key => key !== selectedLocKey && key !== 'fun_time');
    const randomKey = keys[Math.floor(Math.random() * keys.length)];
    selectedLocKey = randomKey;

    const newLoc = locationsData[selectedLocKey];
    const newMult = newLoc.speedMultiplier || 1;

    let newBaseSpeed = (2.0 * newMult) + ((currentLevel - 1) * 0.1);
    currentBulletSpeed = newBaseSpeed * 1.1;
    if (currentBulletSpeed > 5) currentBulletSpeed = 5;

    let newBaseRate = 1200 / newMult;
    let rateDecrease = (currentLevel - 1) * 50;
    currentSpawnRate = (newBaseRate - rateDecrease) * 0.9;
    if (currentSpawnRate < 200) currentSpawnRate = 200;

    startGame(true);
    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
    bonusTimeout = setTimeout(exitBonusRound, 30000);
}

function exitBonusRound() {
    if (!isBonusRound) return;
    if (bonusTimeout) clearTimeout(bonusTimeout);
    isBonusRound = false;
    if (savedState) {
        selectedLocKey = savedState.loc;
        currentLevel = savedState.level;
        currentBulletSpeed = savedState.speed;
        currentSpawnRate = savedState.rate;
    } else {
        currentBulletSpeed = 2;
        currentSpawnRate = 1200;
    }
    if (currentBulletSpeed > 10) currentBulletSpeed = 10;
    if (currentSpawnRate < 300) currentSpawnRate = 300;
    startGame(true);
}

// --- BOSS BATTLE LOGIC ---
// --- BOSS BATTLE LOGIC ---
const bossHud = document.getElementById('boss-hud');
const bossControls = document.getElementById('boss-controls');
const bossEntity = document.getElementById('boss-entity');
const bossHpFill = document.getElementById('boss-hp-fill');
let playerImmunityUntil = 0;
window.startBossBattle = startBossBattle;

function startBossBattle() {
    console.log("Starting Boss Battle...");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

    isBossBattle = true;
    bossBattleOccurred = true;
    isPlaying = true;

    // Initialize Coordinates properly
    if (!centerX) updateDimensions();
    bossX = centerX;
    bossY = 100;
    playerBossX = centerX;
    playerBossY = window.innerHeight - 220;
    bossMaxHP = 100;
    bossHP = 100;

    // Reset HP Bar
    if (bossHpFill) bossHpFill.style.width = '100%';

    // FIX 1: Always use Rat King for Boss Battle (Do not overwrite with Location Boss)
    if (bossEntity) {
        bossEntity.src = 'rat_boss.png'; // FORCE RAT KING
        bossEntity.style.display = 'block';
    }

    playerImmunityUntil = Date.now() + 2000;
    cancelAnimationFrame(gameLoopId);
    gameLoopId = requestAnimationFrame(gameLoop);

    if (player) {
        player.classList.remove('hidden');
        player.style.left = playerBossX + 'px';
        player.style.top = playerBossY + 'px';
    }
    if (startScreen) startScreen.classList.add('hidden');
    if (gameOverScreen) gameOverScreen.classList.add('hidden');
    if (balanceEl) balanceEl.classList.remove('hidden');

    // Hide Orbit
    const orbitPath = document.getElementById('orbit-path');
    if (orbitPath) orbitPath.style.display = 'none';

    // Music
    try {
        stopMusic(); // Ensure everything stopped first
        const bossMusic = new Audio('bossfight.mp3');
        bossMusic.loop = true;
        bossMusic.volume = 0.6;
        bossMusic.play().catch(e => console.error("Music play fail", e));
        trackBoss = bossMusic;
    } catch (e) { }

    // Clear Game Loop Items
    bullets.forEach(b => b.el.remove()); bullets = [];
    coins.forEach(c => c.el.remove()); coins = [];
    bossBullets.forEach(b => b.el.remove()); bossBullets = [];
    playerProjectiles.forEach(p => p.el.remove()); playerProjectiles = [];
    if (mysteryBox) { mysteryBox.el.remove(); mysteryBox = null; }
    clearInterval(bulletInterval);

    // UI
    const ui = document.getElementById('ui-layer');
    if (ui) ui.classList.add('boss-mode');
    if (bossHud) bossHud.classList.remove('hidden');
    if (bossControls) {
        bossControls.classList.remove('hidden');
        bossControls.style.pointerEvents = 'auto';
    }

    const centerBase = document.getElementById('center-base');
    if (centerBase) centerBase.style.display = 'none';

    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('warning');
}

function updateBossBattle() {
    try {
        // Move Boss
        const t = Date.now();
        const amp = (window.innerWidth / 2) - 60;
        bossX = centerX + Math.sin(t * 0.002) * amp;
        bossY = 100;
        if (bossEntity) {
            bossEntity.style.left = `${bossX}px`;
            bossEntity.style.top = `${bossY}px`;
        }

        // Move Player
        let moveDir = 0;
        if (joystickActive) {
            moveDir = joystickDeltaX;
        } else {
            if (keyLeft) moveDir = -1;
            if (keyRight) moveDir = 1;
        }

        const speed = 10 * timeScale;
        playerBossX += moveDir * speed;
        if (playerBossX < 30) playerBossX = 30;
        if (playerBossX > window.innerWidth - 30) playerBossX = window.innerWidth - 30;

        if (player) {
            player.style.left = `${playerBossX}px`;
            player.style.top = `${playerBossY}px`;
            player.style.transform = 'translate(-50%, -50%) rotate(0deg)'; // Ensure rotation is reset

            // Immunity Flash
            if (Date.now() < playerImmunityUntil) {
                player.style.opacity = (Math.floor(Date.now() / 100) % 2 === 0) ? '0.5' : '1';
            } else {
                player.style.opacity = '1';
            }
        }

        // Boss Shoot
        if (Date.now() - lastBossShot > 800) {
            spawnBossBullet();
            lastBossShot = Date.now();
        }
        updateBossProjectiles();
    } catch (e) { console.error(e); }
}

function spawnBossBullet() {
    const startX = bossX;
    const startY = bossY + 60;
    const r = Math.random();
    let mode = 'normal';
    if (bossHP < 30 && r < 0.4) mode = 'spread';
    else if (r < 0.6) mode = 'target';

    const createBullet = (vx, vy) => {
        const b = document.createElement('div');
        b.className = 'boss-bullet';
        gameContainer.appendChild(b);
        bossBullets.push({ el: b, x: startX, y: startY, vx: vx, vy: vy });
    };

    if (mode === 'spread') {
        createBullet(0, 5);
        createBullet(-2.5, 4.3);
        createBullet(2.5, 4.3);
    } else if (mode === 'target') {
        const dx = playerBossX - startX;
        const dy = playerBossY - startY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0) createBullet((dx / dist) * 6, (dy / dist) * 6);
        else createBullet(0, 6);
    } else {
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
    playerProjectiles.push({ el: p, x: playerBossX, y: playerBossY - 40, vx: 0, vy: -20 });
    if (tg.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
}

function updateBossProjectiles() {
    for (let i = bossBullets.length - 1; i >= 0; i--) {
        const b = bossBullets[i];
        b.x += b.vx;
        b.y += b.vy;
        b.el.style.left = `${b.x}px`;
        b.el.style.top = `${b.y}px`;

        if (Date.now() >= playerImmunityUntil) {
            if (Math.abs(b.x - playerBossX) < 30 && Math.abs(b.y - playerBossY) < 30) {
                gameOver(); return;
            }
        }
        if (b.y > window.innerHeight) { b.el.remove(); bossBullets.splice(i, 1); }
    }
    for (let i = playerProjectiles.length - 1; i >= 0; i--) {
        const p = playerProjectiles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.el.style.left = `${p.x}px`;
        p.el.style.top = `${p.y}px`;
        if (Math.abs(p.x - bossX) < 40 && Math.abs(p.y - bossY) < 60) {
            bossHP -= 4;
            if (bossHpFill) bossHpFill.style.width = `${(bossHP / bossMaxHP) * 100}%`;
            p.el.remove();
            playerProjectiles.splice(i, 1);
            if (bossEntity) {
                bossEntity.style.filter = "drop-shadow(0 0 30px red) brightness(2)";
                setTimeout(() => bossEntity.style.filter = "drop-shadow(0 0 20px rgba(255,0,0,0.6))", 50);
            }
            if (bossHP <= 0) bossVictory();
            continue;
        }
        if (p.y < -50) { p.el.remove(); playerProjectiles.splice(i, 1); }
    }
}

function bossVictory() {
    isBossBattle = false;
    bossBullets.forEach(b => b.el.remove()); bossBullets = [];
    playerProjectiles.forEach(p => p.el.remove()); playerProjectiles = [];
    if (bossHud) bossHud.classList.add('hidden');
    if (bossControls) {
        bossControls.classList.add('hidden');
        bossControls.style.pointerEvents = 'none';
        const knob = document.getElementById('joystick-knob');
        if (knob) knob.style.transform = 'translate(-50%, -50%)';
    }
    const ui = document.getElementById('ui-layer');
    if (ui) ui.classList.remove('boss-mode');

    totalBalance += 1000;
    score += 500;
    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');

    const centerBase = document.getElementById('center-base');
    if (centerBase) centerBase.style.display = 'block';

    bulletInterval = setInterval(spawnBullet, currentSpawnRate / timeScale);
    spawnCoinsCircle();

    if (trackBoss) { trackBoss.pause(); trackBoss.currentTime = 0; }
    if (track1) track1.play().catch(e => console.error("Resume", e));
}

function gameOver() {
    if (isBonusRound) { exitBonusRound(); return; }

    bossBullets.forEach(b => b.el.remove());
    playerProjectiles.forEach(p => p.el.remove());
    bossHud.classList.add('hidden');
    bossControls.classList.add('hidden');
    isBossBattle = false;

    // FIX 4: Clear Game/Location Background so Menu Video is visible
    gameContainer.style.backgroundImage = 'none';
    gameContainer.style.backgroundColor = 'transparent';

    // Restore Menu Video
    if (bgVideo) {
        bgVideo.style.display = 'block';
        if (bgVideo.src.includes('bossfon')) {
            bgVideo.src = 'bg_optimized_v2.mp4';
        }
        bgVideo.play().catch(e => { });
    }

    const centerBase = document.getElementById('center-base');
    if (centerBase) centerBase.style.display = 'block';

    const orbitPath = document.getElementById('orbit-path');
    if (orbitPath) orbitPath.style.display = 'none';

    isPlaying = false;
    if (mysteryBox) { mysteryBox.el.remove(); mysteryBox = null; }
    clearInterval(bulletInterval);
    clearInterval(coinInterval);
    cancelAnimationFrame(gameLoopId);
    stopMusic();

    finalScoreEl.innerText = score;
    totalBalanceEl.innerText = totalBalance;
    gameOverScreen.classList.remove('hidden');
    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
    balanceEl.classList.add('hidden');
    saveProgress();
}

function returnToMenu() {
    isPlaying = false;
    clearInterval(bulletInterval);
    clearInterval(coinInterval);
    cancelAnimationFrame(gameLoopId);

    // FIX 3: Music Overlay & Restart Menu Music
    stopMusic();
    playMusic(trackMenu);

    bullets.forEach(b => b.el.remove());
    coins.forEach(c => c.el.remove());
    bullets = []; coins = [];
    bossBullets.forEach(b => b.el.remove()); bossBullets = [];
    playerProjectiles.forEach(p => p.el.remove()); playerProjectiles = [];

    gameOverScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
    gameContainer.classList.remove('night-mode');

    // FIX 4: Clear Game/Location Background
    gameContainer.style.backgroundImage = 'none';
    gameContainer.style.backgroundColor = 'transparent';

    if (bgVideo) {
        bgVideo.style.display = 'block';
        if (bgVideo.src.includes('bossfon')) {
            bgVideo.src = 'bg_optimized_v2.mp4';
        }
        bgVideo.play().catch(e => { });
    }
    player.classList.add('hidden');
    balanceEl.classList.add('hidden');

    if (bossHud) bossHud.classList.add('hidden');
    if (bossControls) bossControls.classList.add('hidden');

    totalBalanceEl.innerText = totalBalance;
}

// --- HELPER FUNCTIONS ---
function loadAudio() {
    if (audioLoaded) return;
    try {
        if (trackMenu) trackMenu.load();
        if (track1) track1.load();
        if (track2) track2.load();
        if (trackBoss) trackBoss.load();

        // Unlock audio context on iOS/Chrome
        const unlock = () => {
            // FIX 3: Only play menu music if NOT in game
            if (!isPlaying && trackMenu) trackMenu.play().catch(e => { });
            audioLoaded = true;
            document.removeEventListener('touchstart', unlock);
            document.removeEventListener('click', unlock);
        };
        document.addEventListener('touchstart', unlock, { once: true });
        document.addEventListener('click', unlock, { once: true });
    } catch (e) { console.error("Audio Load Error", e); }
}

function playMusic(track) {
    if (!track) return;
    stopMusic();
    track.currentTime = 0;
    track.play().catch(e => console.log("Music play prevented", e));
}

function stopMusic() {
    if (trackMenu) { trackMenu.pause(); trackMenu.currentTime = 0; }
    if (track1) { track1.pause(); track1.currentTime = 0; }
    if (track2) { track2.pause(); track2.currentTime = 0; }
    if (trackBoss) { trackBoss.pause(); trackBoss.currentTime = 0; }
}
