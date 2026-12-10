from aiogram import Router

from handlers.admin import router as admin_router
from handlers.payments import router as payments_router
from handlers.start import router as start_router
from handlers.menu import router as menu_router

main_router = Router()
main_router.include_router(admin_router)
main_router.include_router(payments_router)
main_router.include_router(start_router)
main_router.include_router(menu_router)