import logging
import sqlite3
import json
import asyncio
from aiogram import Bot, Dispatcher, types, Router
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton, InlineQueryResultGame, InlineQueryResultArticle, InputTextMessageContent
from aiogram.filters import Command
import os

# --- CONFIG ---
def load_env():
    # Simple manual .env loader to avoid dependencies
    try:
        with open('.env') as f:
            for line in f:
                if '=' in line and not line.startswith('#'):
                    key, value = line.strip().split('=', 1)
                    os.environ[key] = value
    except FileNotFoundError:
        pass

load_env()

TOKEN = os.getenv("BOT_TOKEN", "YOUR_BOT_TOKEN_HERE") 
GAME_SHORT_NAME = os.getenv("GAME_SHORT_NAME", "orbit")
GAME_URL = "https://lilgoldie.github.io/platinagame/"

# Если ты не создавал игру через /newgame, мы будем использовать просто WebApp кнопку, это проще.
USE_NATIVE_GAME = False 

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
    # Check existing
    c.execute("SELECT best_score, balance FROM players WHERE id=?", (user_id,))
    row = c.fetchone()
    
    current_best = 0
    current_balance = 0
    if row:
        current_best = row[0]
        current_balance = row[1]
    
    # Logic: Score updates only if higher. Balance updates always (add diff? no, JS sends total).
    # Wait, simple logic: Update best score if new is higher. Update balance to latest.
    
    new_best = max(current_best, score)
    # Balance handling: Ideally server calculates, but for now trust client
    
    if row:
        c.execute("UPDATE players SET username=?, first_name=?, best_score=?, balance=? WHERE id=?", 
                  (username, first_name, new_best, balance, user_id))
    else:
        c.execute("INSERT INTO players VALUES (?,?,?,?,?)", (user_id, username, first_name, score, balance))
        new_best = score
        
    conn.commit()
    conn.close()
    return new_best

def get_leaderboard():
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute("SELECT first_name, best_score FROM players ORDER BY best_score DESC LIMIT 10")
    rows = c.fetchall()
    conn.close()
    return rows

# --- API SERVER (For Game JS) ---
async def handle_save_score(request):
    try:
        data = await request.json()
        # Validate data
        user_id = data.get('user_id')
        score = data.get('score')
        balance = data.get('balance')
        username = data.get('username', 'Unknown')
        first_name = data.get('first_name', 'Player')
        
        if not user_id:
            return web.json_response({'status': 'error', 'message': 'No user_id'}, status=400)
            
        new_best = update_player(user_id, username, first_name, int(score), int(balance))
        
        # Optional: Send SetGameScore to Telegram if using Native Game
        # await bot.set_game_score(user_id, new_best, chat_id=..., message_id=...) 
        
        return web.json_response({'status': 'ok', 'new_best': new_best})
    except Exception as e:
        return web.json_response({'status': 'error', 'message': str(e)}, status=500)

async def handle_get_data(request):
    user_id = request.query.get('id')
    if not user_id:
        return web.json_response({'status': 'error'}, status=400)
        
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute("SELECT best_score, balance FROM players WHERE id=?", (user_id,))
    row = c.fetchone()
    conn.close()
    
    if row:
        return web.json_response({'best_score': row[0], 'balance': row[1]})
    else:
        return web.json_response({'best_score': 0, 'balance': 0}) # New player

async def handle_leaderboard(request):
    top = get_leaderboard()
    return web.json_response({'leaderboard': top})

# --- BOT ---
router = Router()

@router.inline_query()
async def inline_handler(query: types.InlineQuery):
    # Create a game button
    
    # Вариант 1: Native Game (требует настройки в BotFather)
    # result = InlineQueryResultGame(id="1", game_short_name=GAME_SHORT_NAME)
    
    # Вариант 2: Article with WebApp Button (Universal)
    # This is better if you haven't set up /newgame yet
    
    results = []
    
    # 1. Play Button
    kb = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="🚀 PLAY ORBIT", web_app=types.WebAppInfo(url=GAME_URL))
    ]])
    
    results.append(InlineQueryResultArticle(
        id="play_orbit",
        title="Platina Orbit Run",
        description="Tap to play! Collect coins and escape the Matrix.",
        thumbnail_url="https://lilgoldie.github.io/platinagame/1769085933769.png", # Avatar
        input_message_content=InputTextMessageContent(message_text="Let's race in Platina Orbit! 🚀"),
        reply_markup=kb
    ))
    
    await query.answer(results, cache_time=1)

# --- MAIN ---
async def main():
    # Init DB
    init_db()
    
    # 1. Start Web Server
    app = web.Application()
    app.add_routes([
        web.post('/api/save', handle_save_score),
        web.get('/api/load', handle_get_data),
        web.get('/api/leaderboard', handle_leaderboard),
    ])
    
    # CORS (Important for GitHub Pages to talk to us)
    import aiohttp_cors
    cors = aiohttp_cors.setup(app, defaults={
        "*": aiohttp_cors.ResourceOptions(
            allow_credentials=True,
            expose_headers="*",
            allow_headers="*",
        )
    })
    for route in list(app.router.routes()):
        cors.add(route)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, '0.0.0.0', 8080)
    await site.start()
    print("✅ API Server running on port 8080")
    
    # 2. Start Bot
    bot = Bot(token=TOKEN)
    dp = Dispatcher()
    dp.include_router(router)
    
    print("✅ Bot polling started...")
    try:
        await dp.start_polling(bot)
    finally:
        await bot.session.close()

if __name__ == "__main__":
    asyncio.run(main())
