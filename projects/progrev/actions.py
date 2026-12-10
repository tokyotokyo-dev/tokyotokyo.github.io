import asyncio
import random
from pyrogram import Client
from pyrogram.enums import ChatType
from pyrogram.errors import FloodWait
from config import RANDOM_PHRASES, REACTIONS

class TelegramActions:
    def __init__(self, client: Client):
        self.client = client

    async def safe_execute(self, func, *args, **kwargs):
        try:
            return await func(*args, **kwargs)
        except FloodWait as e:
            await asyncio.sleep(e.value)
            return await func(*args, **kwargs)

    async def simulate_reading(self, chat_id):
        messages = await self.safe_execute(self._history, chat_id, 30)
        for message in messages:
            await asyncio.sleep(random.uniform(0.5, 2.0))

    async def _history(self, chat_id, limit):
        return [message async for message in self.client.get_chat_history(chat_id, limit=limit)]

    async def _search_chats(self, keyword):
        chats = {}
        async for message in self.client.search_global(keyword, limit=50):
            chat = message.chat
            if chat and chat.type == ChatType.SUPERGROUP and chat.username:
                chats[chat.id] = chat
        return list(chats.values())

    async def join_random_chat(self, keyword):
        valid_chats = await self.safe_execute(self._search_chats, keyword)
        if valid_chats:
            target = random.choice(valid_chats)
            joined = await self.safe_execute(self.client.join_chat, target.username)
            return joined.id, joined.title
        return None, None

    async def send_reaction(self, chat_id):
        messages = await self.safe_execute(self._history, chat_id, 20)
        for message in messages:
            if message.text:
                await self.safe_execute(self.client.send_reaction, chat_id, message.id, random.choice(REACTIONS))
                break

    async def send_random_msg(self, chat_id):
        text = random.choice(RANDOM_PHRASES)
        await self.safe_execute(self.client.send_message, chat_id, text)

    async def visit_profile(self, chat_id):
        members = await self.safe_execute(self._members, chat_id)
        for member in members:
            if not member.user.is_bot:
                await self.safe_execute(self.client.get_chat, member.user.id)
                await asyncio.sleep(random.randint(3, 7))
                break

    async def _members(self, chat_id):
        return [member async for member in self.client.get_chat_members(chat_id, limit=10)]
