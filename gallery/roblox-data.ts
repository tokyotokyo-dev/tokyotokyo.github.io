import toiletTowerDefense from './scripts/toilet-tower-defense.lua?raw'

export type RobloxScript = { id: string; name: string; placeId: number; code: string; stack: string; note?: string }
export const loader = 'loadstring(game:HttpGet("https://raw.githubusercontent.com/saint-tools/SaintHubScripts/main/Loader.lua"))()'
export const robloxScripts: readonly RobloxScript[] = [
  { id: 'murder-mystery-2', name: 'Murder Mystery 2', placeId: 142823291, code: loader, stack: 'Luau (Roblox)' },
  { id: 'rivals', name: 'Rivals', placeId: 17625359962, code: loader, stack: 'Luau (Roblox)' },
  { id: 'anime-adventures', name: 'Anime Adventures', placeId: 8304191830, code: loader, stack: 'Luau (Roblox)' },
  { id: 'ro-ghoul', name: 'Ro-Ghoul', placeId: 914010731, code: 'loadstring(game:HttpGet("https://raw.githubusercontent.com/tokyotokyo-dev/roghoul/refs/heads/main/roghoul.lua"))()', stack: 'Luau (Roblox)', note: 'Full deobfuscated.' },
  { id: 'toilet-tower-defense', name: 'Toilet Tower Defense', placeId: 13775256536, code: toiletTowerDefense, stack: 'Luau (Roblox)' },
]

export const scriptUrl = (id: string) => `/?section=roblox&script=${id}`
export const discordInvite = 'https://discord.gg/2YmjZ9wMUy'
export const discordApi = 'https://discord.com/api/v10/invites/2YmjZ9wMUy?with_counts=true&with_expiration=true'
