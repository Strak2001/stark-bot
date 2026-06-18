const http = require('http');
http.createServer((req, res) => {
   res.write("Le bot est en ligne !");
   res.end();
}).listen(process.env.PORT || 3000);
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const fs = require('fs');
require('dotenv').config();

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMembers
    ]
});

// --- CONFIGURATION DES RÔLES ---
const ROLES_EVOLUTION = [
    { name: "Hollow (Non classifié)", minXp: 0, id: "1516886191838855278" },
    { name: "Menos (Actif Membre)", minXp: 5000, id: "1516887527368163348" },
    { name: "Adjuchas (Animateur)", minXp: 10000, id: "1516887565008109611" },
    { name: "Vasto Lorde (Modo)", minXp: 15000, id: "1516887685107679322" }
];

const ESPADA_ROLES = [
    "1516888104407928953", // Espada 1
    "1516888048640725174", // Espada 3
    "1516888005280006275", // Espada 4
    "1516887975345131540", // Espada 5
    "1516887925881569330", // Espada 6
    "1516887887977910322", // Espada 7
    "1516887858345152572", // Espada 8
    "1516887793840951459", // Espada 9
    "1516887732297662756"  // Espada 10
];

// --- PHRASES DE LEVEL UP ALÉATOIRES ---
const LEVEL_UP_PHRASES = [
    "🔥 Une immense pression spirituelle se dégage... Bien joué <@USER> ! Tu passes au rang supérieur : **RANK** !",
    "⚡ Ton Reiatsu augmente drastiquement ! Félicitations <@USER>, tu évolues et obtiens le rang **RANK** !",
    "💀 Le Hueco Mundo tremble... <@USER> vient de franchir un cap et devient un **RANK** !",
    "✨ Quelle puissance ! Bien joué <@USER>, ton ascension continue. Te voilà désormais au rang de **RANK** !"
];

// --- SAUVEGARDE DE L'XP ---
let xpData = {};
if (fs.existsSync('./xp.json')) {
    xpData = JSON.parse(fs.readFileSync('./xp.json', 'utf-8'));
}

function saveXp() {
    fs.writeFileSync('./xp.json', JSON.stringify(xpData, null, 4));
}

// --- SUIVI DE L'ANTI-SPAM ---
let spamTracker = {};

// --- MISE À JOUR DES RÔLES, TOP 10 ET VÉRIFICATION LEVEL UP ---
async function updateRanksAndTop10(guild, triggerMessage = null) {
    if (!guild) return;

    const allUsers = Object.keys(xpData)
        .map(id => ({ userId: id, xp: xpData[id] }))
        .sort((a, b) => b.xp - a.xp);
    
    // 1. Rôles normaux et détection Level Up
    for (const userData of allUsers) {
        const member = await guild.members.fetch(userData.userId).catch(() => null);
        if (!member) continue;

        let targetRole = ROLES_EVOLUTION[0];
        for (const roleLevel of ROLES_EVOLUTION) {
            if (userData.xp >= roleLevel.minXp) {
                targetRole = roleLevel;
            }
        }

        if (targetRole.id && !member.roles.cache.has(targetRole.id)) {
            const rolesToRemove = ROLES_EVOLUTION.map(r => r.id).filter(id => id !== targetRole.id);
            
            // On vérifie si le membre avait déjà un des anciens rôles pour éviter d'envoyer un message au tout premier message envoyé sur le serveur
            const hadPreviousRole = member.roles.cache.some(r => rolesToRemove.includes(r.id));

            await member.roles.remove(rolesToRemove).catch(() => null);
            await member.roles.add(targetRole.id).catch(() => null);

            // Si on a passé un message textuel en paramètre et que le joueur a vraiment évolué (pas son premier message à 0.5 XP)
            if (triggerMessage && triggerMessage.author.id === userData.userId && hadPreviousRole) {
                // Choisir une phrase au hasard
                const randomPhrase = LEVEL_UP_PHRASES[Math.floor(Math.random() * LEVEL_UP_PHRASES.length)];
                // Remplacer les étiquettes par les vraies valeurs
                const formattedMessage = randomPhrase
                    .replace("<@USER>", `<@${userData.userId}>`)
                    .replace("RANK", targetRole.name);
                
                // Envoyer le message de félicitations dans le salon
                triggerMessage.channel.send(formattedMessage).catch(() => null);
            }
        }
    }

    // 2. Top 10 Espada
    for (let i = 0; i < ESPADA_ROLES.length; i++) {
        const roleId = ESPADA_ROLES[i];
        const topUser = allUsers[i];
        const role = guild.roles.cache.get(roleId);
        if (!role) continue;

        if (topUser) {
            const currentOwnerId = topUser.userId;
            
            role.members.forEach(async (member) => {
                if (member.id !== currentOwnerId) await member.roles.remove(roleId).catch(() => null);
            });

            const targetMember = await guild.members.fetch(currentOwnerId).catch(() => null);
            if (targetMember && !targetMember.roles.cache.has(roleId)) {
                const otherEspadaRoles = ESPADA_ROLES.filter(id => id !== roleId);
                await targetMember.roles.remove(otherEspadaRoles).catch(() => null);
                await targetMember.roles.add(roleId).catch(() => null);
            }
        } else {
            role.members.forEach(async (member) => await member.roles.remove(roleId).catch(() => null));
        }
    }
}

// --- ENREGISTREMENT DES COMMANDES SLASH SUR DISCORD ---
const commands = [
    new SlashCommandBuilder()
        .setName('rank')
        .setDescription('Affiche ton XP actuelle et ton niveau.'),
    new SlashCommandBuilder()
        .setName('addxp')
        .setDescription('Ajoute de l\'XP à un membre (Admin uniquement).')
        .addUserOption(option => option.setName('cible').setDescription('Le membre qui reçoit l\'XP').setRequired(true))
        .addNumberOption(option => option.setName('montant').setDescription('Le montant d\'XP à donner').setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
        .setName('resetxp')
        .setDescription('Réinitialise l\'XP (Admin uniquement).')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(sub => {
            return sub.setName('membre')
               .setDescription('Reset l\'XP d\'un joueur précis')
               .addUserOption(opt => opt.setName('cible').setDescription('Le joueur à reset').setRequired(true));
        })
        .addSubcommand(sub => {
            return sub.setName('tout')
               .setDescription('⚠️ RESET TOUTE L\'XP DU SERVEUR');
        })
].map(command => command.toJSON());

client.once('ready', async () => {
    console.log(`Bot connecté en tant que ${client.user.tag}!`);

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    try {
        console.log('Mise à jour des commandes slash (/) lancée...');
        await rest.put(
            Routes.applicationCommands(client.user.id),
            { body: commands },
        );
        console.log('Commandes slash (/) enregistrées avec succès !');
    } catch (error) {
        console.error(error);
    }
});

// --- GESTION DES COMMANDES SLASH ---
client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    const { commandName } = interaction;

    if (commandName === 'rank') {
        const xp = xpData[interaction.user.id] || 0;
        return interaction.reply({ content: `⚔️ **${interaction.user.username}**, tu as actuellement **${xp} XP**. Continue comme ça !`, ephemeral: true });
    }

    if (commandName === 'addxp') {
        const cible = interaction.options.getUser('cible');
        const montant = interaction.options.getNumber('montant');

        if (!xpData[cible.id]) xpData[cible.id] = 0;
        xpData[cible.id] += montant;
        saveXp();

        await interaction.reply({ content: `✨ **${montant} XP** ont été ajoutés à <@${cible.id}> !` });
        
        // On passe un faux objet message ici pour forcer la vérification de niveau lors d'un ajout manuel d'XP
        const fakeMessage = { channel: interaction.channel, author: cible };
        await updateRanksAndTop10(interaction.guild, fakeMessage);
    }

    if (commandName === 'resetxp') {
        const subcommand = interaction.options.getSubcommand();

        if (subcommand === 'membre') {
            const cible = interaction.options.getUser('cible');
            xpData[cible.id] = 0;
            saveXp();
            await interaction.reply({ content: `🔄 L'XP de <@${cible.id}> a été remise à **0**.` });
        } 
        else if (subcommand === 'tout') {
            xpData = {};
            saveXp();
            await interaction.reply({ content: `🚨 **🚨 L'XP de TOUT LE SERVEUR a été réinitialisée par un administrateur !**` });
        }
        await updateRanksAndTop10(interaction.guild);
    }
});

// --- ENREGISTREMENT ET VÉRIFICATION DES MESSAGES (XP + ANTI-SPAM) ---
client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    // ----- SYSTÈME ANTI-SPAM -----
    const channelId = message.channel.id;
    const authorId = message.author.id;

    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
        if (!spamTracker[channelId]) {
            spamTracker[channelId] = { lastAuthorId: authorId, count: 1 };
        } else {
            if (spamTracker[channelId].lastAuthorId === authorId) {
                spamTracker[channelId].count++;
            } else {
                spamTracker[channelId].lastAuthorId = authorId;
                spamTracker[channelId].count = 1;
            }
        }

        if (spamTracker[channelId].count >= 15) {
            spamTracker[channelId].count = 0;

            try {
                await message.member.timeout(5 * 60 * 1000, "Spam de 15 messages consécutifs");
                return message.channel.send(`🚫 <@${authorId}> a envoyé 15 messages d'affilée. Il est exclu (Time Out) pendant 5 minutes pour calmer le spam.`);
            } catch (err) {
                console.error("Impossible d'exclure le membre : ", err);
            }
        }
    }

    // ----- AJOUT DE L'XP -----
    if (!xpData[authorId]) xpData[authorId] = 0;
    xpData[authorId] += 0.5;
    saveXp();

    // On donne le message actuel à la fonction pour qu'elle puisse y répondre en cas de Level Up
    await updateRanksAndTop10(message.guild, message);
});

// --- XP VOCAL (Toutes les 30 minutes) ---
setInterval(async () => {
    for (const [guildId, guild] of client.guilds.cache) {
        const voiceStates = guild.voiceStates.cache;
        for (const [memberId, state] of voiceStates) {
            if (state.member.user.bot || !state.channelId) continue;

            const isMutedOrAfk = state.selfDeaf || state.selfMute || state.channel.id === guild.afkChannelId;
            const xpGain = isMutedOrAfk ? 2 : 5;

            if (!xpData[memberId]) xpData[memberId] = 0;
            xpData[memberId] += xpGain;
        }
        saveXp();
        await updateRanksAndTop10(guild);
    }
}, 30 * 60 * 1000);

client.login(process.env.DISCORD_TOKEN);
