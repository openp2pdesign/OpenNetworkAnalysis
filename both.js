// OpenNetworkAnalysis, client and server: the brand, the colours and the
// texts. Imported by the platform's lib/product.js. A project has no data of
// its own here: the network comes from what the platform already keeps.
import { defineProduct } from '/imports/platform/api.js';
import { brand } from './brand.js';
import tokens from './tokens.json';
import './i18n/en.i18n.json';

export default defineProduct({
    brand: brand,
    tokens: tokens
});
