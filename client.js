// OpenNetworkAnalysis, client: the view "Network". Imported by the
// platform's client/product.js. The drawing and its libraries are loaded only
// when the view opens (ui/network/network.js).
import { defineProduct } from '/imports/platform/api.js';
import './both.js';
import './ui/network/network.css';
import './ui/network/network.html';
import './ui/network/network.js';
import './ui/network_view.html';
import './ui/network_view.js';

export default defineProduct({
    projectPage: {
        tabs: [{
            id: 'ona-network',
            slug: 'network',
            title: 'ona_network_title',
            label: 'ona_network',
            help: 'ona_network_help',
            icon: 'fa fa-share-alt',
            template: 'OnaNetworkView',
            order: 10
        }]
    }
});
