import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api';
import { Upload, Users, Plus, Receipt, IndianRupee } from 'lucide-react';

const GroupDetails = () => {
  const { id } = useParams();
  const [group, setGroup] = useState(null);
  const [balances, setBalances] = useState({});
  const [debts, setDebts] = useState([]);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchGroupData();
  }, [id]);

  const fetchGroupData = async () => {
    try {
      const [groupRes, balRes, debtRes] = await Promise.all([
        api.get(`/groups/${id}`),
        api.get(`/groups/${id}/balances`),
        api.get(`/groups/${id}/debts`)
      ]);
      setGroup(groupRes.data);
      setBalances(balRes.data);
      setDebts(debtRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!newMemberEmail) return;
    try {
      await api.post(`/groups/${id}/members`, { email: newMemberEmail });
      setNewMemberEmail('');
      fetchGroupData();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to add member');
    }
  };

  if (loading || !group) return <div>Loading...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">{group.name}</h1>
          <p className="text-slate-500 mt-1">{group.description}</p>
        </div>
        <Link to={`/groups/${id}/import`} className="btn-secondary flex items-center space-x-2">
          <Upload size={18} />
          <span>Import CSV</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Expenses */}
        <div className="lg:col-span-2 space-y-6">
          <div className="glass-card p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold flex items-center space-x-2">
                <Receipt className="text-indigo-500" />
                <span>Recent Expenses</span>
              </h2>
              <button className="text-sm btn-primary">Add Expense</button>
            </div>
            
            <div className="space-y-4">
              {group.expenses?.map(exp => (
                <div key={exp.id} className="flex justify-between items-center p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <div>
                    <h4 className="font-semibold text-slate-800">{exp.title}</h4>
                    <p className="text-xs text-slate-500">
                      Paid by {exp.paidBy?.name} on {new Date(exp.date).toLocaleDateString()} • {exp.splitType} split
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-lg text-slate-900">{exp.currency} {exp.amount}</span>
                  </div>
                </div>
              ))}
              {(!group.expenses || group.expenses.length === 0) && (
                <div className="text-center py-6 text-slate-500">No expenses yet.</div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Balances & Members */}
        <div className="space-y-6">
          <div className="glass-card p-6 border-t-4 border-t-indigo-500">
            <h2 className="text-xl font-bold mb-4 flex items-center space-x-2">
              <IndianRupee className="text-indigo-500" />
              <span>Settle Up</span>
            </h2>
            <div className="space-y-3">
              {debts.map((debt, i) => (
                <div key={i} className="p-3 bg-red-50 text-red-800 rounded-xl text-sm font-medium flex justify-between items-center border border-red-100">
                  <div>
                    <span className="font-bold">{debt.fromName}</span> owes <span className="font-bold">{debt.toName}</span>
                  </div>
                  <div>₹{debt.amount.toFixed(2)}</div>
                </div>
              ))}
              {debts.length === 0 && (
                <div className="text-center text-teal-600 bg-teal-50 p-3 rounded-xl font-medium">All settled up!</div>
              )}
            </div>
          </div>

          <div className="glass-card p-6">
            <h2 className="text-xl font-bold mb-4 flex items-center space-x-2">
              <Users className="text-indigo-500" />
              <span>Members ({group.members?.length})</span>
            </h2>
            
            <form onSubmit={handleAddMember} className="flex space-x-2 mb-4">
              <input 
                type="email" 
                placeholder="Add member by email..." 
                className="input-field flex-1 text-sm"
                value={newMemberEmail}
                onChange={e => setNewMemberEmail(e.target.value)}
              />
              <button type="submit" className="bg-indigo-600 text-white p-2 rounded-xl hover:bg-indigo-700 transition">
                <Plus size={20} />
              </button>
            </form>

            <div className="space-y-3 max-h-[300px] overflow-y-auto">
              {group.members?.map(m => {
                const bal = balances[m.userId]?.netBalance || 0;
                return (
                  <div key={m.id} className="flex justify-between items-center p-2 rounded-lg hover:bg-slate-50">
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-full bg-slate-200 flex justify-center items-center font-bold text-slate-600 text-sm">
                        {m.user.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-sm font-semibold">{m.user.name}</div>
                        {!m.isActive && <div className="text-xs text-red-500">Inactive</div>}
                      </div>
                    </div>
                    <div className={`text-sm font-bold ${bal > 0 ? 'text-teal-600' : bal < 0 ? 'text-red-600' : 'text-slate-400'}`}>
                      {bal > 0 ? '+' : ''}{bal.toFixed(2)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GroupDetails;
