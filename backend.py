import os
import logging
import sqlite3
import json
import asyncio
from aiogram import Bot, Dispatcher, types, Router, F
from aiogram.filters import Command
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton, InlineQueryResultGame, CallbackQuery
from aiohttp import web
import aiohttp_cors

# Logging
logging.basicConfig(level=logging.INFO)

ADMIN_ID = 7548760150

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
    # Create table with inventory column
    c.execute('''CREATE TABLE IF NOT EXISTS players
                 (id INTEGER PRIMARY KEY, username TEXT, first_name TEXT, best_score INTEGER, balance INTEGER, inventory TEXT)''')
    
    # Migration: Add inventory column if it doesn't exist
    try:
        c.execute("ALTER TABLE players ADD COLUMN inventory TEXT")
    except sqlite3.OperationalError:
        pass # Column already exists
        
    conn.commit()
    conn.close()

def update_player(user_id, username, first_name, score, balance, inventory_json):
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute("SELECT best_score, balance FROM players WHERE id=?", (user_id,))
    row = c.fetchone()
    
    current_best = 0
    is_record = False
    
    if row:
        current_best = row[0]
    
    if score > current_best:
        new_best = score
        is_record = True
    else:
        new_best = current_best
    
    if row:
        c.execute("UPDATE players SET username=?, first_name=?, best_score=?, balance=?, inventory=? WHERE id=?", 
                  (username, first_name, new_best, balance, inventory_json, user_id))
    else:
        c.execute("INSERT INTO players (id, username, first_name, best_score, balance, inventory) VALUES (?,?,?,?,?,?)", 
                  (user_id, username, first_name, score, balance, inventory_json))
        new_best = score
        # First game is technically a record, but maybe don't spam? Let's say yes.
        is_record = True
        
    conn.commit()
    conn.close()
    return new_best, is_record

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
        if '?' in base_url:
            final_url = f"{base_url}&api={tunnel_url}"
        else:
            final_url = f"{base_url}?api={tunnel_url}"
        print(f"DEBUG: Generated Game URL: {final_url}")
        return final_url
    print(f"DEBUG: No tunnel URL found, returning base: {base_url}")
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
        inventory = data.get('inventory', ["liga"]) # Default inv if not provided

        inline_message_id = data.get('inline_message_id')
        
        # Serialize list to JSON
        if isinstance(inventory, list):
            inventory_str = json.dumps(inventory)
        else:
             inventory_str = json.dumps(["liga"]) # Fallback

        if not user_id: return web.json_response({'status': 'error'}, status=400)
        
        print(f"DEBUG: Saving user {user_id}: score={score}, balance={balance}, inv={inventory_str}")
        new_best, is_record = update_player(user_id, username, first_name, score, balance, inventory_str)
        print(f"DEBUG: Saved! New best: {new_best}, Is record: {is_record}")
        
        if bot_instance:
            # 1. Update TG Score Table (optional, may fail for inline games)
            if score > 0 and inline_message_id: 
                try:
                    await bot_instance.set_game_score(user_id=user_id, score=new_best, inline_message_id=inline_message_id, force=True)
                    print(f"DEBUG: Score set in Telegram leaderboard")
                except Exception as e:
                    print(f"Note: Could not update Telegram leaderboard (this is OK): {e}")
            
            # 2. Send DM if Record (ONLY if score > 0)
            if is_record and score > 0:
                try:
                    msg_text = f"🏆 <b>NEW RECORD!</b>\n\nCongratulations, {first_name}!\nYou scored: <b>{new_best}</b> points in Platina Orbit! 🚀"
                    await bot_instance.send_message(user_id, msg_text, parse_mode="HTML")
                    print(f"DEBUG: Record notification sent to user {user_id}")
                except Exception as e:
                    print(f"Could not send DM to {user_id}: {e}")

        return web.json_response({'status': 'ok', 'new_best': new_best})
    except Exception as e:
        print(f"Save error: {e}")
        return web.json_response({'status': 'error', 'message': str(e)}, status=500)

async def handle_get_data(request):
    user_id = request.query.get('id')
    if not user_id: return web.json_response({'status': 'error'}, status=400)
    conn = sqlite3.connect('players.db')
    c = conn.cursor()
    c.execute("SELECT best_score, balance, inventory FROM players WHERE id=?", (user_id,))
    row = c.fetchone()
    conn.close()
    
    data = {'best_score': 0, 'balance': 0, 'inventory': ['liga']}
    if row:
        inv_list = ['liga']
        if row[2]:
            try:
                inv_list = json.loads(row[2])
            except: pass
        data = {'best_score': row[0], 'balance': row[1], 'inventory': inv_list}
        
    return web.json_response(data)

async def handle_leaderboard(request):
    return web.json_response({'status': 'ok'})

# --- BOT HANDLERS ---
router = Router()

@router.message(Command("balance"))
async def cmd_balance(message: types.Message):
    print(f"DEBUG: /balance called by {message.from_user.id}")
    if message.from_user.id != ADMIN_ID:
        return 
    try:
        parts = message.text.split()
        if len(parts) < 2:
            await message.answer("⚠️ Usage: /balance <amount> [user_id]")
            return
            
        amount = int(parts[1])
        target_id = ADMIN_ID
        
        if len(parts) > 2:
            target_id = int(parts[2])
        
        conn = sqlite3.connect('players.db')
        c = conn.cursor()
        
        c.execute("SELECT id FROM players WHERE id=?", (target_id,))
        if c.fetchone():
            c.execute("UPDATE players SET balance=? WHERE id=?", (amount, target_id))
            await message.answer(f"✅ Balance set to {amount} for ID {target_id}")
        else:
            # Create user if not exists (Admin case or manual add)
            c.execute("INSERT INTO players (id, username, first_name, best_score, balance) VALUES (?, ?, ?, ?, ?)", 
                      (target_id, "Unknown", "Unknown", 0, amount))
            await message.answer(f"✅ Created user {target_id} with balance {amount}")
                      
        conn.commit()
        conn.close()
        
    except Exception as e:
        print(f"Balance error: {e}")
        await message.answer(f"❌ Error: {e}")

@router.inline_query()
async def inline_handler(query: types.InlineQuery):
    results = [
        InlineQueryResultGame(
            id="1",
            game_short_name=GAME_SHORT_NAME
        )
    ]
    await query.answer(results)

@router.callback_query()
async def game_callback(callback_query: CallbackQuery):
    if callback_query.game_short_name == GAME_SHORT_NAME:
         url = get_game_url()
         imid = callback_query.inline_message_id
         user = callback_query.from_user
         
         # Add parameters
         params = []
         if imid:
            params.append(f"imid={imid}")
         if user:
            params.append(f"user_id={user.id}")
            params.append(f"first_name={user.first_name or 'Player'}")
            params.append(f"username={user.username or 'unknown'}")
         
         if params:
            symbol = '&' if '?' in url else '?'
            url += symbol + '&'.join(params)
         
         try:
            await callback_query.answer(url=url)
         except Exception as e:
            print(f"Warning: Callback answer failed (likely timeout): {e}")
    else:
         await callback_query.answer(text=f"Error: Wrong game name. Check .env vs BotFather.")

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
    
    app = web.Application()
    app.add_routes([
        web.post('/api/save', handle_save_score),
        web.get('/api/load', handle_get_data),
    ])
    
    cors = aiohttp_cors.setup(app, defaults={"*": aiohttp_cors.ResourceOptions(allow_credentials=True, expose_headers="*", allow_headers="*")})
    for route in list(app.router.routes()): cors.add(route)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, '0.0.0.0', 8081) # Port 8081
    await site.start()
    
    print("✅ SERVER READY (Port 8081)")
    
    await dp.start_polling(bot)

if __name__ == "__main__":
    asyncio.run(main())
