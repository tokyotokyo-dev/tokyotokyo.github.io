import asyncio
import random
from datetime import datetime
from actions import TelegramActions
from config import KEYWORDS, ACTION_DELAY_MIN, ACTION_DELAY_MAX

class WarmerOrchestrator:
    def __init__(self, client, db, session_name):
        self.client = client
        self.db = db
        self.session_name = session_name
        self.actions = TelegramActions(client)

    async def jitter(self):
        await asyncio.sleep(random.randint(ACTION_DELAY_MIN, ACTION_DELAY_MAX))

    async def run_daily_plan(self):
        if self.db.has_run_today(self.session_name):
            return False
        acc_data = self.db.get_account(self.session_name)
        day = acc_data[2]
        
        if day == 1:
            chat_id, title = await self.actions.join_random_chat(random.choice(KEYWORDS))
            if chat_id:
                self.db.add_chat(self.session_name, chat_id, title)
                await self.jitter()
                await self.actions.simulate_reading(chat_id)
                await self.jitter()
                await self.actions.send_reaction(chat_id)
            else:
                return False
                
        elif day == 2:
            chat_id, title = await self.actions.join_random_chat(random.choice(KEYWORDS))
            if chat_id:
                self.db.add_chat(self.session_name, chat_id, title)
                await self.jitter()
                await self.actions.send_random_msg(chat_id)
                await self.jitter()
                await self.actions.visit_profile(chat_id)
            else:
                return False

        elif day >= 3:
            chat_id = self.db.get_random_chat(self.session_name)
            if chat_id:
                await self.actions.simulate_reading(chat_id)
                await self.jitter()
                await self.actions.send_reaction(chat_id)
                if day >= 4:
                    await self.jitter()
                    await self.actions.send_random_msg(chat_id)
                await self.jitter()
                await self.actions.visit_profile(chat_id)
            else:
                return False
        
        self.db.update_day(self.session_name, day + 1 if day < 7 else 7)
        return True
