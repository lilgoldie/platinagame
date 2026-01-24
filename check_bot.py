import os
import asyncio
from aiogram import Bot

def load_env():
    try:
        with open('.env') as f:
            for line in f:
                if '=' in line and not line.startswith('#'):
                    key, value = line.strip().split('=', 1)
                    os.environ[key] = value
    except FileNotFoundError: pass

load_env()

TOKEN = os.getenv("BOT_TOKEN", "").strip()

async def main():
    print(f"Checking token: {TOKEN[:5]}...{TOKEN[-5:] if len(TOKEN)>5 else ''}")
    if not TOKEN:
        print("❌ NO TOKEN FOUND IN .env")
        return

    try:
        bot = Bot(token=TOKEN)
        me = await bot.get_me()
        print(f"✅ SUCCESS! Bot found: @{me.username} (ID: {me.id})")
        await bot.session.close()
    except Exception as e:
        print(f"❌ ERROR: {e}")

if __name__ == "__main__":
    asyncio.run(main())
