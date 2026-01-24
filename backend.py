import os
import logging
import sqlite3
import json
import asyncio
from aiogram import Bot, Dispatcher, types, Router, F
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton, InlineQueryResultGame, CallbackQuery
from aiohttp import web
import aiohttp_cors

# Logging
logging.basicConfig(level=logging.INFO)

# --- CONFIG ---
def load_env():
    try:
        with open('.env') as f:
            for line in f:
                if '=' in line and not line.startswith('#'):
                    key, value = line.strip().split('=', 1)
                    os.environ[key] = value
    except FileNotFoundError: pass

load_env()

TOKEN = os.getenv("BOT_TOKEN", "")
GAME_SHORT_NAME = os.getenv("GAME_SHORT_NAME", "orbit") 
DEFAULT_GAME_URL = "https://lilgoldie.github.io/platinagame/"

# --- DATABASE ---
def init_db():
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute('''CREATE TABLE IF NOT EXISTS players
                 (id INTEGER PRIMARY KEY, username TEXT, first_name TEXT, best_score INTEGER, balance INTEGER)''')
    conn.commit()
    conn.close()

def update_player(user_id, username, first_name, score, balance):
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute("SELECT best_score, balance FROM players WHERE id=?", (user_id,))
    row = c.fetchone()
    
    current_best = 0
    if row:
        current_best = row[0]
    
    # We only update DB score if it's higher. But for game logic, we might need to know if it's high score.
    new_best = max(current_best, score)
    
    if row:
        c.execute("UPDATE players SET username=?, first_name=?, best_score=?, balance=? WHERE id=?", 
                  (username, first_name, new_best, balance, user_id))
    else:
        c.execute("INSERT INTO players VALUES (?,?,?,?,?)", (user_id, username, first_name, score, balance))
        new_best = score
        
    conn.commit()
    conn.close()
    return new_best

# --- HELPER: Get dynamic URL ---
def get_game_url():
    tunnel_url = None
    if os.path.exists("tunnel_url.txt"):
        try:
            with open("tunnel_url.txt", "r") as f:
                tunnel_url = f.read().strip()
        except: pass
    
    base_url = DEFAULT_GAME_URL
    if tunnel_url:
        return f"{base_url}?api={tunnel_url}"
    return base_url

# --- API SERVER ---
bot_instance = None # Will set in main

async def handle_save_score(request):
    try:
        data = await request.json()
        user_id = data.get('user_id')
        score = int(data.get('score', 0))
        balance = int(data.get('balance', 0))
        username = data.get('username', 'Unknown')
        first_name = data.get('first_name', 'Player')
        
        # Additional params for setGameScore
        inline_message_id = data.get('inline_message_id')
        chat_id = data.get('chat_id')
        message_id = data.get('message_id')

        if not user_id: return web.json_response({'status': 'error'}, status=400)
            
        new_best = update_player(user_id, username, first_name, score, balance)
        
        # Set Score in Telegram
        # Only set if score > 0. TG updates table automatically.
        if bot_instance and (score > 0): 
            try:
                if inline_message_id:
                    await bot_instance.set_game_score(user_id=user_id, score=new_best, inline_message_id=inline_message_id, force=True)
                    print(f"Sent score to TG (inline): {new_best}")
                elif chat_id and message_id:
                    await bot_instance.set_game_score(user_id=user_id, score=new_best, chat_id=chat_id, message_id=message_id, force=True)
                    print(f"Sent score to TG (chat): {new_best}")
            except Exception as e:
                # This error happens if score is not higher than previous or message too old, safe to ignore usually
                pass

        return web.json_response({'status': 'ok', 'new_best': new_best})
    except Exception as e:
        print(f"Save error: {e}")
        return web.json_response({'status': 'error', 'message': str(e)}, status=500)

async def handle_get_data(request):
    user_id = request.query.get('id')
    if not user_id: return web.json_response({'status': 'error'}, status=400)
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute("SELECT best_score, balance FROM players WHERE id=?", (user_id,))
    row = c.fetchone()
    conn.close()
    if row: return web.json_response({'best_score': row[0], 'balance': row[1]})
    else: return web.json_response({'best_score': 0, 'balance': 0})

# --- BOT HANDLERS ---
router = Router()

@router.inline_query()
async def inline_handler(query: types.InlineQuery):
    # Return NATIVE GAME button
    # This requires the game to be created in BotFather with short name GAME_SHORT_NAME
    results = [
        InlineQueryResultGame(
            id="1",
            game_short_name=GAME_SHORT_NAME
        )
    ]
    await query.answer(results)

@router.callback_query(F.game_short_name == GAME_SHORT_NAME)
async def game_callback(callback_query: CallbackQuery):
    # When user clicks "Play", we send the URL
    url = get_game_url()
    
    # Pass inline_message_id to game so it can report score back
    imid = callback_query.inline_message_id
    if imid:
        if '?' in url:
            url += f"&imid={imid}"
        else:
            url += f"?imid={imid}"
            
    print(f"Launching game: {url}")
    await callback_query.answer(url=url)

# --- MAIN ---
async def main():
    init_db()
    global bot_instance
    
    if not TOKEN:
        print("❌ ERROR: BOT_TOKEN is missing in .env")
        return

    bot = Bot(token=TOKEN)
    bot_instance = bot
    dp = Dispatcher()
    dp.include_router(router)
    
    # Web App
    app = web.Application()
    app.add_routes([
        web.post('/api/save', handle_save_score),
        web.get('/api/load', handle_get_data),
    ])
    
    cors = aiohttp_cors.setup(app, defaults={"*": aiohttp_cors.ResourceOptions(allow_credentials=True, expose_headers="*", allow_headers="*")})
    for route in list(app.router.routes()): cors.add(route)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, '0.0.0.0', 8080)
    await site.start()
    
    print("✅ SERVER READY (Native Game Mode)")
    print(f"   Game Short Name: {GAME_SHORT_NAME}")
    
    await dp.start_polling(bot)

if __name__ == "__main__":
    asyncio.run(main())
