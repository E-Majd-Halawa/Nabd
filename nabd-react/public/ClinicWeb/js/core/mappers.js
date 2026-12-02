// Pure mapping functions between frontend and API shapes

export function patientToApi(p) {
  return {
    name: p.name,
    phone: p.phone,
    birth: p.birth,
    gender: p.gender,
    allergies: p.allergies,
    address: p.address,
    nationalId: p.nationalId || '',
  };
}

export function patientFromApi(p) {
  return {
    id: p.id,
    name: p.name,
    phone: p.phone || '',
    birth: p.birth || '',
    gender: p.gender || '',
    allergies: p.allergies || '',
    address: p.address || '',
    nationalId: p.nationalId || '',
    version: p.version,
    createdAt: p.createdAt,
  };
}

export function visitToApi(v) {
  return {
    apptId: v.apptId,
    patientId: v.patientId,
    doctorId: v.doctorId,
    diagnosis: v.diagnosis,
  };
}

export function visitFromApi(v) {
  return {
    id: v.id,
    apptId: v.apptId,
    patientId: v.patientId,
    doctorId: v.doctorId,
    diagnosis: v.diagnosis,
    version: v.version,
    createdAt: v.createdAt,
  };
}
