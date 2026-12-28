// The brand. The logos are provisional: to replace them, put the new files in
// public/ with the same names.
import { file } from './files.js';

export const brand = {
    name: 'OpenNetworkAnalysis',
    mark: '%%%',
    title: 'OpenNetworkAnalysis',
    description: 'The network of the people of a project: who discusses with whom, and who works on the same things.',
    logo: {
        small: file('logo-small.svg'),
        large: file('logo-large.svg')
    },
    headTags: [
        '<link rel="icon" type="image/svg+xml" href="' + file('logo-tile.svg') + '">',
        '<meta name="theme-color" content="#253494">'
    ]
};
