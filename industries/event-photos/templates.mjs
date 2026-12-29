export const templates = [
  {
    name: 'Professional camera and private ZIPs', plan: { capture: 'camera', signup: 'group', delivery: 'zip' }, accent: '#603e83',
    tasks: [
      ['photographer', 'Choose a folder for the camera batch and make a copy of the originals.'],
      ['organiser', 'Install and check local matching on the event computer.'],
      ['reviewer', 'Check the names and remove any uncertain matches.'],
      ['organiser', 'Review one private selection before handing out ZIPs.'],
    ],
  },
  {
    name: 'Live event with guest links', plan: { capture: 'both', signup: 'selfie', delivery: 'link' }, accent: '#875022',
    tasks: [
      ['organiser', 'Confirm how guests opt in and how long their photos will be kept.'],
      ['photographer', 'Check phone uploads and the camera import folder.'],
      ['reviewer', 'Review every suggestion before sharing a gallery.'],
      ['organiser', 'Test the guest address from another device.'],
    ],
  },
  {
    name: 'Staff portraits by phone', plan: { capture: 'phone', signup: 'staff', delivery: 'later' }, accent: '#325486',
    tasks: [
      ['organiser', 'Review the staff directory and mark anyone who has left.'],
      ['photographer', 'Confirm the selected employee before taking each portrait.'],
      ['reviewer', 'Check names and pictures together before choosing how to deliver them.'],
    ],
  },
  {
    name: 'Existing headshots and camera batches', plan: { capture: 'camera', signup: 'library', delivery: 'zip' }, accent: '#236557',
    tasks: [
      ['organiser', 'Confirm permission to use existing headshots and review the People Library.'],
      ['photographer', 'Check the camera folder and the event selected for import.'],
      ['reviewer', 'Compare uncertain matches with the original portraits.'],
      ['organiser', 'Review the approved photos for each person before export.'],
    ],
  },
];
