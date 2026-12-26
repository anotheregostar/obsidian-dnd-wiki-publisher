import {COMMANDS} from './commands.mjs';
if(!process.argv.includes('--apply')){
 console.log(JSON.stringify(COMMANDS,null,2));process.exit(0);
}
const id=process.env.DISCORD_APPLICATION_ID,guild=process.env.DISCORD_TEST_GUILD_ID,token=process.env.DISCORD_BOT_TOKEN;
if(!/^\d{16,22}$/.test(id||'')||!/^\d{16,22}$/.test(guild||'')||!token)throw Error('Set application ID, test guild ID and a secret bot token; scope is test guild only.');
// Create/update named commands individually, never bulk-delete unrelated commands.
for(const command of COMMANDS){
 const r=await fetch('https://discord.com/api/v10/applications/'+id+'/guilds/'+guild+'/commands',{method:'POST',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},body:JSON.stringify(command)});
 if(!r.ok)throw Error('Command registration failed: '+r.status+' ('+command.name+')');
 console.log('Registered /'+command.name);
}
