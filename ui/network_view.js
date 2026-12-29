// The view "Network": the network of the people of the current project.
// Its source is the platform's method projectNetwork; its look is its own.
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { currentProjectId } from '/imports/platform/api.js';
import { networkLook } from './network_look.js';

Template.OnaNetworkView.helpers({
    // As a list, so that another project makes another network
    projects: function() {
        const id = currentProjectId();
        return id ? [{ _id: id }] : [];
    },
    sourceOf: id => ({ ask: options => Meteor.callAsync('projectNetwork', id, options) }),
    look: () => networkLook
});
