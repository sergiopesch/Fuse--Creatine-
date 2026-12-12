// Keep local static serving and the deployable directory on the same allowlist.
module.exports = {
    pages: ['index', 'research-lab', 'admin', 'dashboard', 'terms', 'privacy'],
    directories: ['assets', 'css', 'js'],
    files: ['robots.txt', 'site.webmanifest', 'sitemap.xml'],
};
