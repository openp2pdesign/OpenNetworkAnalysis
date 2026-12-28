// The view "Our network": the network of the people of the current project.
// Its source is the platform's method projectNetwork; its look is its own.
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { currentProjectId } from '/imports/platform/api.js';
import { ourNetworkLook } from './our_network_look.js';

Template.OnaOurNetwork.helpers({
    // As a list, so that another project makes another network
    projects: function() {
        const id = currentProjectId();
        return id ? [{ _id: id }] : [];
    },
    sourceOf: id => ({ ask: options => Meteor.callAsync('projectNetwork', id, options) }),
    look: () => ourNetworkLook
});
