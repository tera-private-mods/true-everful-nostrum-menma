/* eslint-disable no-undef */
// Nostrum items
const ITEMS_NOSTRUM = [
    420001, // Reborn Multi-Nostrum
    152898, 184659, 201005, // Everful Nostrum
    201006, // 30-Day Everful Nostrum
    201007, // 7-Day Everful Nostrum
    201008, // 1-Day Everful Nostrum
    201022, // Elite Everful Nostrum
    200999, // Prime Everful Nostrum
    855604,
    200998, // Major Everful Nostrum
    200997 // Minor Everful Nostrum
];

// Premium Nostrum items (Asura/Agaia/ArboreaReborn)
const ITEMS_NOSTRUM_PREMIUM = [
    89067, // Multi-Nostrum: Power (Asura)
    207546, // Multi-Nostrum / Multi-Nostrum: Crit (Asura)
    420007, // Reborn Multi-Nostrum (VIP)
    280060, // Brave Multi-Nostrum (Agaia)
    280061, // Strong Multi-Nostrum (Agaia)
    184659, 201005 // Everful Nostrum
];

// Canephora items (Asura)
const ITEMS_CANEPHORA = [
    216616, // Canephora Potion (Asura 1h 12%)
    216617, // Canephora Potion (Asura 1h 12%)
    216618, // Strong Canephora Potion (Asura 30m 15%)
    216619, // Strong Canephora Potion (Asura 30m 15%)
    150535, // Strong Canephora Potion (Asura)
    150543, // Canephora Potion (Asura)
    167001 // Canephora Potion (Asura)
];

// Premium Canephora items (Asura)
const ITEMS_CANEPHORA_PREMIUM = [
    150534 // Strong Canephora Potion (Asura VIP)
];

const ITEMS_PREMIUM = [...ITEMS_NOSTRUM_PREMIUM, ...ITEMS_CANEPHORA_PREMIUM];

// Nostrum buffs
const BUFFS_NOSTRUM = [
    900008, // Reborn Multi-Nostrum
    4020, 4021, 4024, 4025, // Prime Battle Solution, (Guide)
    4030, 4031, 4032, 4033, 4040, // Everful Nostrum
    4041, 4042, 4043, // Multi-Nostrum
    6090, 6091, 6092 // Blessing of Wisdom
];

// Food buffs
const BUFFS_FOOD = [
    // 70228, // Fish Soup
    // 70232, // Fish Steak
    // 70233, // Fish Fritters
    70243, // Spicy Fish Buffet
    70244, // Hot Fish Buffet
    70245 // Salty Fish Buffet
];

// Canephora buffs
const BUFFS_CANEPHORA = [
    4953, // Canephora Potion
    4955 // Strong Canephora Potion
];

// Tempestuous Savage Draught item
const ITEM_SAVAGE = 150942;

// Tempestuous Savage Draught buffs
const BUFFS_SAVAGE = [1251];

// Other buffs
const BUFF_RES_INVINCIBLE = 1134;
const BUFF_PHOENIX = 6007;

const SettingsUI = require('tera-mod-ui').Settings;
const Vec3 = require('tera-vec3');

function ClientMod(mod) {
    this.premiumItems = new Map();

    mod.clientInterface.once('ready', async () => {
        const items = await mod.queryData('/ItemData/Item@id=?/', [ITEMS_PREMIUM], true, false, ['id', 'requiredLevel']);
        for (const { attributes } of items)
            this.premiumItems.set(attributes.id, attributes);
    });
}

function NetworkMod(mod) {
    mod.game.initialize(['me', 'me.abnormalities', 'inventory', 'contract']);

    const { premiumItems } = mod.clientMod;
    const premiumSlots = new Map();
    const item_cooldowns = {};
    let nextCanephoraAttempt = 0;

    function itemCooldown(id) {
        return Math.max(0, (item_cooldowns[mod.game.me.gameId].get(id) || 0) - Date.now());
    }

    // Abnormality tracking
    function abnormalityDuration(id) {
        const abnormality = mod.game.me.abnormalities[id];
        return abnormality ? abnormality.remaining : 0n;
    }

    mod.hook('S_PREMIUM_SLOT_DATALIST', 2, event => {
        premiumSlots.clear();
        for (const set of event.sets) {
            for (const entry of set.inventory) {
                if (entry.type !== 1 || entry.amount === 0 || !ITEMS_PREMIUM.includes(entry.id))
                    continue;

                premiumSlots.set(entry.id, {
                    packet: { set: set.id, slot: entry.slot, type: entry.type, id: entry.id },
                    readyAt: Date.now() + Number(entry.cooldownRemaining || 0)
                });
            }
        }
    });

    mod.hook('S_PREMIUM_SLOT_OFF', 'event', () => {
        premiumSlots.clear();
    });

    mod.hook('S_START_COOLTIME_ITEM', 1, event => {
        item_cooldowns[mod.game.me.gameId].set(event.item, Date.now() + (event.cooldown * 1000));
    });

    function usePremiumSlot(slot) {
        const item = premiumItems.get(slot.packet.id);
        if (!item || mod.game.me.level < item.requiredLevel)
            return false;

        mod.send('C_USE_PREMIUM_SLOT', 1, slot.packet);
        return true;
    }

    function useItem(item) {
        if (itemCooldown(item) > 0)
            return;

        mod.send('C_USE_ITEM', 3, {
            gameId: mod.game.me.gameId,
            id: item,
            dbid: 0,
            target: 0,
            amount: 1,
            dest: new Vec3(0, 0, 0),
            loc: new Vec3(0, 0, 0),
            w: 0,
            unk1: 0,
            unk2: 0,
            unk3: 0,
            unk4: 1
        });
    }

    function useNostrum() {
        // Use MT/Agaia premium nostrum
        const preferredId = parseInt(mod.settings.nostrum_item);
        const mt_nostrum_item = ITEMS_NOSTRUM_PREMIUM.includes(preferredId) && premiumSlots.get(preferredId);
        if (mt_nostrum_item) {
            // Check if we need to use MT/Agaia premium nostrum
            if (!BUFFS_FOOD.some(buff => abnormalityDuration(buff) > BigInt(60 * 1000)))
                usePremiumSlot(mt_nostrum_item);

            return;
        }

        // Search and use another premium nostrum
        for (const item of ITEMS_NOSTRUM_PREMIUM) {
            const premium_slot = premiumSlots.get(item);
            if (premium_slot) {
                // Check if we need to use everful nostrum
                if (!BUFFS_NOSTRUM.some(buff => abnormalityDuration(buff) > BigInt(60 * 1000)))
                    usePremiumSlot(premium_slot);

                return;
            }
        }

        // Search in inventory and use nostrum item (no premium)
        for (const item of ITEMS_NOSTRUM) {
            if (mod.game.inventory.findAllInBagOrPockets(item).length !== 0) {
                // Check if we need to use everful nostrum
                if (!BUFFS_NOSTRUM.some(buff => abnormalityDuration(buff) > BigInt(60 * 1000)))
                    useItem(item);

                return;
            }
        }
    }

    function useCanephora() {
        const now = Date.now();
        if (now < nextCanephoraAttempt || BUFFS_CANEPHORA.some(buff => abnormalityDuration(buff) > 0n))
            return;

        // Wait for the VIP slot even on cooldown instead of spending a potion.
        const premiumId = ITEMS_CANEPHORA_PREMIUM.find(id => premiumSlots.has(id));
        if (premiumId) {
            const slot = premiumSlots.get(premiumId);
            if (slot.readyAt > now || itemCooldown(premiumId) > 0)
                return;

            if (!usePremiumSlot(slot))
                return;
        } else {
            const item = ITEMS_CANEPHORA.find(id =>
                itemCooldown(id) === 0 && mod.game.inventory.findAllInBagOrPockets(id).length !== 0);
            if (!item)
                return;

            useItem(item);
        }

        // Allow time for the server to report the buff or cooldown.
        nextCanephoraAttempt = now + 5000;
    }

    function useSavage() {
        // Check if a stronger buff is present
        if (BUFFS_SAVAGE.some(buff => abnormalityDuration(buff) > BigInt(10 * 1000)))
            return;

        // Use savage item
        if (mod.game.inventory.findAllInBagOrPockets(ITEM_SAVAGE).length !== 0)
            useItem(ITEM_SAVAGE);
    }

    function useItems() {
        // Check if enabled and premium items available
        if (!mod.settings.enabled || (mod.settings.dungeon_only && !mod.game.me.inDungeon) || (!mod.settings.civil_unrest && mod.game.me.inCivilUnrest))
            return;

        // Check if we can use premium items right now
        if (!mod.game.isIngame || mod.game.isInLoadingScreen || !mod.game.me.alive || mod.game.me.mounted || mod.game.me.inBattleground || mod.game.contract.active)
            return;

        const protectedAfterResurrection = abnormalityDuration(BUFF_PHOENIX) > 0n ||
            (mod.settings.keep_resurrection_invincibility && abnormalityDuration(BUFF_RES_INVINCIBLE) > 0n);
        if (!protectedAfterResurrection) {
            useNostrum();
            if (mod.settings.use_canephora)
                useCanephora();
        }

        if (mod.settings.use_savage && (mod.game.me.inDungeon || (mod.settings.civil_unrest && mod.game.me.inCivilUnrest)))
            useSavage();
    }

    // Main
    let interval = null;
    function start() {
        stop();
        interval = mod.setInterval(useItems, mod.settings.interval);
    }

    function stop() {
        if (interval) {
            mod.clearInterval(interval);
            interval = null;
        }
    }

    function isRunning() {
        return !!interval;
    }

    mod.game.on('leave_loading_screen', () => {
        if (!item_cooldowns[mod.game.me.gameId])
            item_cooldowns[mod.game.me.gameId] = new Map();
    });

    mod.game.on('enter_game', () => {
        if (!item_cooldowns[mod.game.me.gameId])
            item_cooldowns[mod.game.me.gameId] = new Map();

        start();
    });

    mod.game.on('leave_game', () => {
        stop();
        premiumSlots.clear();
        nextCanephoraAttempt = 0;
    });

    mod.game.me.on('resurrect', () => {
        // Reset interval to wait a bit until on-resurrection abnormalities (e.g. phoenix buffs) are applied to make sure we don't overwrite them
        start();
    });

    // User interaction & settings UI
    mod.command.add('ten', {
        $default() {
            if (ui) {
                ui.show();
                if (ui.ui.window) {
                    ui.ui.window.webContents.on('did-finish-load', () => {
                        ui.ui.window.webContents.executeJavaScript(
                            "!function(){var e=document.getElementById('close-btn');e.style.cursor='default',e.onclick=function(){window.parent.close()}}();"
                        );
                    });
                }
            } else {
                mod.settings.enabled = !mod.settings.enabled;
                mod.command.message(mod.settings.enabled ? 'enabled' : 'disabled');
            }
        },
        canephora(mode, ...extra) {
            if (mode !== undefined)
                mode = mode.toLowerCase();
            if (extra.length || (mode !== undefined && mode !== 'on' && mode !== 'off'))
                return mod.command.message('Usage: ten canephora [on|off]');

            mod.settings.use_canephora = mode === undefined ? !mod.settings.use_canephora : mode === 'on';
            mod.saveSettings();
            // This Toolbox UI reads checkbox values only when the window loads.
            if (ui && ui.ui.window)
                ui.ui.window.webContents.reload();
            mod.command.message(mod.settings.use_canephora ? 'Canephora enabled' : 'Canephora disabled');
        },
        on() {
            mod.settings.enabled = true;
            mod.command.message('enabled');
        },
        off() {
            mod.settings.enabled = false;
            mod.command.message('disabled');
        }
    });

    let ui = null;
    if (global.TeraProxy.GUIMode) {
        ui = new SettingsUI(mod, require('./settings_structure'), mod.settings, {
            width: 750,
            height: 322,
            resizable: false
        });
        ui.on('update', settings => {
            mod.settings = settings;

            if (isRunning()) {
                stop();
                start();
            }
        });

        this.destructor = () => {
            if (ui) {
                ui.close();
                ui = null;
            }
        };
    }
}

module.exports = { ClientMod, NetworkMod };