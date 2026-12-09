import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupVoiceAliases} from '../lib/kasir-voice-aliases.mjs';

test('business-wide correction wins over local ranking, but conflicting equal choices do not force a result',()=>{
 const local={aoka:{productId:'a',unit:'pcs',count:9},kecap:{productId:'k',unit:'pcs',count:1}};
 const from=(productId,count)=>({alias:'aoka',productId,unit:'pcs',count});
 assert.equal(groupVoiceAliases([from('a',2),from('b',3)],local).aoka.productId,'b');
 assert.equal(groupVoiceAliases([from('a',2),from('b',2)],local).aoka,undefined);
 assert.equal(groupVoiceAliases([],local).kecap.productId,'k');
});
