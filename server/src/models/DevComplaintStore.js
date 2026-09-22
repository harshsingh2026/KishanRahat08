export const DEV_COMPLAINTS = new Map();

export function saveDevComplaint(complaint) {
  const id = complaint._id ? String(complaint._id) : `dev_cmp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const record = {
    ...complaint,
    _id: id,
    id,
    createdAt: complaint.createdAt || new Date(),
    updatedAt: complaint.updatedAt || new Date(),
    toJSON() {
      return { ...this };
    },
  };
  DEV_COMPLAINTS.set(record.complaintId || id, record);
  return record;
}

export function findDevComplaintById(complaintId) {
  for (const item of DEV_COMPLAINTS.values()) {
    if (item.complaintId === complaintId || String(item._id) === String(complaintId)) {
      return item;
    }
  }
  return null;
}

export function findDevComplaintsByUser(userId) {
  const list = [];
  for (const item of DEV_COMPLAINTS.values()) {
    if (String(item.userId) === String(userId)) {
      list.push(item);
    }
  }
  return list;
}

export default {
  DEV_COMPLAINTS,
  saveDevComplaint,
  findDevComplaintById,
  findDevComplaintsByUser,
  findByUser: findDevComplaintsByUser,
};

