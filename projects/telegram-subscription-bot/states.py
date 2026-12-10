from aiogram.fsm.state import State, StatesGroup


class PromoState(StatesGroup):
    waiting_for_code = State()


class BroadcastState(StatesGroup):
    waiting_for_message = State()
    confirm = State()


class AdminPromoState(StatesGroup):
    waiting_for_code = State()
    waiting_for_days = State()
    waiting_for_limit = State()


class AdminEditPromoState(StatesGroup):
    waiting_for_days = State()
    waiting_for_limit = State()