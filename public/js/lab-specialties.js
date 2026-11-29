const labSpecialties = {
  biochimie:'Biochimie clinique',
  hematologie:'Hématologie',
  hemostase:'Hémostase et coagulation',
  immunologie:'Immunologie',
  serologie:'Sérologie',
  bacteriologie:'Bactériologie',
  virologie:'Virologie',
  parasitologie:'Parasitologie',
  mycologie:'Mycologie médicale',
  hormonologie:'Hormonologie',
  biologie_moleculaire:'Biologie moléculaire',
  genetique:'Génétique médicale',
  reproduction:'Biologie de la reproduction',
  toxicologie:'Toxicologie',
  anatomopathologie:'Anatomie et cytologie pathologiques',
};
const labResultChannels = {
  accueil:'Retrait au laboratoire', portail:'Portail patient du laboratoire', prescripteur:'Transmission au prescripteur',
};

if (typeof module !== 'undefined') module.exports = { labSpecialties, labResultChannels };
const labGuide = (() => {
  function fill(select, empty = 'Toutes les spécialités') {
    select.replaceChildren(new Option(empty, ''), ...Object.entries(labSpecialties)
      .sort((a,b) => a[1].localeCompare(b[1],'fr')).map(([code,label]) => new Option(label,code)));
  }

  function display(container, service) {
    container.replaceChildren();
    container.hidden = !service;
    if (!service) return;
    const modes = [service.booking && 'Sur rendez-vous', service.walk_in && 'Sans rendez-vous'].filter(Boolean).join(' ou ');
    const booleanLabel = value => value == null ? '' : value ? 'Oui' : 'Non';
    const list = document.createElement('dl');
    for (const [label, value] of [
      ['Spécialités déclarées', (service.specialties || []).map(id => labSpecialties[id]).filter(Boolean).join(', ')],
      ['Accueil', modes], ['Horaires d’ouverture',service.hours], ['Horaires de prélèvement',service.collection_hours],
      ['Téléphone professionnel',service.phone], ['Délai indicatif des résultats',service.turnaround],
      ['Remise des résultats',(service.result_channels || []).map(id => labResultChannels[id]).filter(Boolean).join(', ')],
      ['Accessibilité en fauteuil',booleanLabel(service.wheelchair_access)],
      ['Prélèvement à domicile',booleanLabel(service.home_collection)],
    ]) {
      if (!value) continue;
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      list.append(term,detail);
    }
    container.append(list);
  }
  return { fill, display };
})();
