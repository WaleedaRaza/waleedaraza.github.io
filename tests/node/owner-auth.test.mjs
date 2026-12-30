import test from 'node:test';
import assert from 'node:assert/strict';
import {GitHub} from '../../blawg/editor/github.js';

function client(account, repository) {
  const gh = new GitHub({token:'fixture', owner:'other-user', repo:'other-repo'});
  gh.req = async (method, path) => {
    assert.equal(method,'GET');
    if (path === '/user') return account;
    assert.equal(path,'');
    return repository;
  };
  return gh;
}
const owner = {login:'WaleedaRaza',id:5};
test('owner access requires verified identity regardless of editable repository fields', async () => {
  for (const user of [{login:'other-user',id:3},{},null]) {
    const gh=client(user,{permissions:{push:true}});
    await assert.rejects(gh.requireOwner(),/Only the BLAWG owner/);
  }
  const gh=client({...owner,login:'waleedaraza'},{permissions:{push:true}});
  await gh.requireOwner();
});
test('explicit read-only access fails and missing permissions require matching owner IDs',async () => {
  await assert.rejects(client(owner,{owner,permissions:{push:false}}).requireOwner(),/write access/);
  await assert.rejects(client(owner,{}).requireOwner(),/write access/);
  await assert.rejects(client(owner,{owner:{id:7}}).requireOwner(),/write access/);
  await client(owner,{owner}).requireOwner();
});
test('identity checks contact the authenticated GitHub user endpoint and fail closed offline',async t => {
  const gh=new GitHub({token:'fixture',owner:'other-user',repo:'other-repo'});
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push(url);
    assert.equal(options.method,'GET');
    assert.equal(options.headers.Authorization,'Bearer fixture');
    return Response.json(calls.length===1?owner:{permissions:{push:true}});
  });
  await gh.requireOwner();
  assert.deepEqual(calls,['https://api.github.com/user','https://api.github.com/repos/other-user/other-repo']);
  globalThis.fetch.mock.mockImplementation(async ()=>{throw Error('unreachable');});
  await assert.rejects(gh.requireOwner(),/Could not reach GitHub/);
});
