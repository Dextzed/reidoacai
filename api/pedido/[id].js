const { infoPedido, erro } = require('../../lib/core');
const { rota, idDaUrl } = require('../../lib/http');
module.exports = rota('GET', (req) => {
  const id = idDaUrl(req);
  if (!/^[0-9a-fA-F-]{8,64}$/.test(id)) throw erro(400, 'ID inválido.');
  return infoPedido(id);
});
