const {hashPassword}=require('./security');
(async()=>{
 const p=process.env.CANELA_BOOTSTRAP_PASSWORD;
 delete process.env.CANELA_BOOTSTRAP_PASSWORD;
 process.stdout.write(await hashPassword(p));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
