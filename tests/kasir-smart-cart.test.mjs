import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changeSmartCart,undoSmartCart} from '../lib/kasir-smart-cart.mjs';
const product = {id:'a',name:'Kecap',stock:24};
const unit = {product_id:'a',name:'pcs',qty:1};
const pack = {product_id:'a',name:'pak',qty:5};
const ctx = {priceOf:u=>u.qty*2000,reprice:r=>r,policy:'tolak'};
test('add, quantity, stock policy and undo share the normal line shape',()=>{
 const a=changeSmartCart([],{action:'add',product,unit,qty:3},ctx);
 assert.equal(a.ok,true);
 assert.deepEqual(a.line,{key:'a|pcs',product_id:'a',name:'Kecap',unit:'pcs',unit_qty:1,qty:3,price:2000,auto:true});
 assert.deepEqual(undoSmartCart(a.cart,a.undo,ctx.reprice),[]);
 const b=changeSmartCart(a.cart,{action:'set-qty',product,unit,line:a.line,qty:4},ctx);
 assert.equal(b.line.qty,4);
 assert.equal(undoSmartCart(b.cart,a.undo,ctx.reprice),null);
 assert.equal(changeSmartCart(b.cart,{action:'add',product,unit,qty:21},ctx).ok,false);
});
test('convert exact quantity, preserve remainder and support manual price without auto pricing',()=>{
 const a=changeSmartCart([],{action:'add',product,unit,qty:12},ctx);
 const b=changeSmartCart(a.cart,{action:'unit',product,unit:pack,line:a.line},ctx);
 assert.equal(b.cart.find(c=>c.unit==='pcs').qty,2);
 assert.equal(b.line.qty,2);
 const c=changeSmartCart(b.cart,{action:'price',product,unit:pack,line:b.line,price:9000},ctx);
 assert.equal(c.line.price,9000);
 assert.equal(c.line.auto,false);
 const d=changeSmartCart(c.cart,{action:'remove',product,line:c.line},ctx);
 assert.equal(d.cart.length,1);
 assert.equal(d.qty,2);
});

test('explicit Visual price is retained and does not become automatic promo pricing',()=>{
 const result=changeSmartCart([],{action:'add',product,unit,qty:2,price:1800},ctx);
 assert.equal(result.line.price,1800);
 assert.equal(result.line.auto,false);
 assert.equal(changeSmartCart([],{action:'add',product,unit,qty:2,price:-5},ctx).ok,false);
});
