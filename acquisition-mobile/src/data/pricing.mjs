// Public, VAT-inclusive website setup prices and indicative mobile budgets in euros.
// Numeric bounds are also used by the structured offers shown on the same pages.
export const priceTiers = {
  web: [
    {
      id: 'essentielle', name: {fr: 'Essentielle', en: 'Essential'}, amount: 299,
      price: {fr: '299 € TTC', en: '€299 incl. VAT'},
      scope: {fr: 'Un site vitrine jusqu’à cinq pages avec un formulaire de contact.', en: 'A brochure website with up to five pages and a contact form.'},
    },
    {
      id: 'business', name: {fr: 'Business', en: 'Business'}, amount: 590,
      price: {fr: '590 € TTC', en: '€590 incl. VAT'},
      scope: {fr: 'Un site vitrine avec des pages et des contenus structurés pour la recherche web et IA.', en: 'A website with pages and content structured for web and AI search.'},
    },
    {
      id: 'premium', name: {fr: 'Premium', en: 'Premium'}, min: 990,
      price: {fr: 'Dès 990 € TTC', en: 'From €990 incl. VAT'},
      scope: {fr: 'Un site connecté au CRM, avec back-office et automatisations définis au devis.', en: 'A website connected to your CRM, with administration and automation scoped in the quote.'},
    },
  ],
  mobile: [
    {
      id: 'essentielle', name: {fr: 'Essentielle', en: 'Essential'}, min: 1990, max: 4990,
      price: {fr: '1 990 à 4 990 € TTC', en: '€1,990–€4,990 incl. VAT'},
      scope: {fr: 'Un parcours principal sur iOS et Android, par exemple consulter une liste et ouvrir une fiche.', en: 'One core journey on iOS and Android, such as browsing a list and opening a detail page.'},
    },
    {
      id: 'business', name: {fr: 'Business', en: 'Business'}, min: 4990, max: 9990,
      price: {fr: '4 990 à 9 990 € TTC', en: '€4,990–€9,990 incl. VAT'},
      scope: {fr: 'Plusieurs parcours avec, selon le projet, des comptes utilisateurs ou des paiements.', en: 'Several journeys, with user accounts or payments depending on the project.'},
    },
    {
      id: 'premium', name: {fr: 'Premium', en: 'Premium'}, above: 9990,
      price: {fr: 'Au-delà de 9 990 € TTC', en: 'Above €9,990 incl. VAT'},
      scope: {fr: 'Des droits avancés, un back-office ou des connexions à vos logiciels métier.', en: 'Advanced permissions, an administration area or integrations with your business software.'},
    },
  ],
};
