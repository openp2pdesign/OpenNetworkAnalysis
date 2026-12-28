// OpenNetworkAnalysis, client: the view "Our network". Imported by the
// platform's client/product.js. The drawing and its libraries are loaded only
// when the view opens (ui/network/network.js).
import { defineProduct } from '/imports/platform/api.js';
import './both.js';
import './ui/network/network.css';
import './ui/network/network.html';
import './ui/network/network.js';
import './ui/our_network.html';
import './ui/our_network.js';

export default defineProduct({
    projectPage: {
        tabs: [{
            id: 'ona-our-network',
            slug: 'our-network',
            title: 'ona_our_network_title',
            label: 'ona_our_network',
            help: 'ona_our_network_help',
            icon: 'fa fa-share-alt',
            template: 'OnaOurNetwork',
            order: 10
        }]
    }
});
