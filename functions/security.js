const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const key = value => crypto.createHash('sha256').update(value).digest('hex');
const normalize = value => String(value ?? '').trim().normalize('NFKC').toLowerCase();
function validPassword(p) {
  return typeof p === 'string' && p.length >= 12 && p.length <= 128 && !/^(password|qwerty|123456|letmein|canela){1,}$/i.test(p);
}
async function hashPassword(p) {
  if (!validPassword(p)) throw new Error('Password must contain 12–128 characters and not be trivially predictable.');
  const salt = crypto.randomBytes(24).toString('hex');
  const hash = await scrypt(p,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return salt+':'+hash.toString('hex');
}
async function verify(p, stored) {
  if(typeof p !== 'string' || p.length > 128) return false;
  const [salt, expected] = (stored || '000000000000000000000000000000000000000000000000:'+ '00'.repeat(64)).split(':');
  const actual = await scrypt(p,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return crypto.timingSafeEqual(actual,Buffer.from(expected,'hex')) && !!stored;
}
const temporary = () => crypto.randomBytes(18).toString('base64url');
module.exports={key,normalize,validPassword,hashPassword,verify,temporary};
