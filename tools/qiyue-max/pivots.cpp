// Search the joint timing of specific coupled trips (e.g. a vampire, its
// approach and the potions one can defer), retaining distinct nearby tours.
#define QIYUE_FLOAT_LIBRARY
#include "float.cpp"
const vector<Order> blocks={
 {100,86,71,70},{86},{100},{159,147,162},{218},{186,154},{4,229},{229},{93,94,319},{128},
 {65,50,49},{48,3,4,229,17},{51,36,21,20},{21,20},{47,64},{199,198,213},{198,213},
 {165,150,151},{210,211,196,421},{96},{52,51},{114,143},{141,142},{221},{110,81,82,83},
 {104},{134,164},{193,223,224},{147,148,149},{89,104},{87,73,298},{43,42},
 {20},{54,69},{185,200,215,440},{3,17},{150},{199,198},{190,175},{61,75},{1,15},
 {94,319},{70,71},{38},{84,309},{208,223,224},{196,421},{156,154},{114},{162},{47},{145,370},{171,396},
 {229,3,17},{93},{198},{21},{42},{36},{86,87},{101,100},{143,186},{124,137},{58,59},{27,25},{69},{44},{197},{19}};
struct SavedP{int val=0;string file;};
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));int tot=stoi(av[3]),limit=ac>5?stoi(av[5]):10;
 string output=av[4],root=av[1];int best=fileScore(root);vector<SavedP> bank={{best,root}};int nsave=0;
 vector<vector<int>> preset={{0,3,9},{0,25,26},{0,21,22,23},{8,9,7},{9,7,35,14},{10,11,9},{15,17,18},{16,17,18},
 {4,5,21,23},{4,5,9},{3,10,11},{8,7,9,19},{12,13,35},{0,2,27},{30,31,25},{18,17,16},{15,9,8},{23,22,53,54},{3,41,9,7},{0,23,56},{4,5,7,9},{20,10,11},{16,17,36},{0,3,63},{15,16,23},{58,13,32}};
 for(int it=0;it<tot;it++){
  int bi=ri(bank.size());if(ri(100)<50){for(int j=0;j<4;j++){int u=ri(bank.size());if(bank[u].val>bank[bi].val)bi=u;}}auto base=bank[bi];auto a=readPlan(base.file);
  auto drop=[&](int id){a.erase(remove_if(a.begin(),a.end(),[&](auto&v){return v.id==id;}),a.end());};
  auto add=[&](int id,int near){if(find_if(a.begin(),a.end(),[&](auto&v){return v.id==id;})!=a.end())return;
   auto it=find_if(a.begin(),a.end(),[&](auto&v){return v.id==near;});a.insert(it==a.end()?a.end()-1:it,{id,0,0});};
  int opt=ri(100)<55?0:1+ri(12);if(opt==1||opt==2)drop(197);if(opt==2){drop(198);drop(213);}
  if(opt==3)drop(19);if(opt==4){drop(51);drop(52);}if(opt==5){add(40,25);drop(44);}
  if(opt==6)add(148,147);if(opt==7){drop(167);drop(144);}if(opt==8)add(42,43);
  if(opt==9){drop(69);drop(54);}if(opt==10)drop(47);if(opt==11){drop(19);drop(65);add(63,48);}if(opt==12)drop(87);
  Order addkeys;for(int k=0;k<3;k++){int count=0;Order held;for(auto&v:a){int t=datatype(v.id);if(t==4+k)count++;if(t==18&&k==1)count--;if(t==35+k)held.push_back(v.id);}
   while((int)held.size()>count&&!held.empty()){int j=ri(held.size());drop(held[j]);held.erase(held.begin()+j);}
   while((int)held.size()<count){int id=450+32*k;while(find(held.begin(),held.end(),id)!=held.end())id++;
    add(id,k==0?199:65);held.push_back(id);addkeys.push_back(id);}
  }
  vector<int> sel=it<(int)preset.size()?preset[it]:ri(100)<52?preset[ri(preset.size())]:vector<int>{ri(blocks.size()),ri(blocks.size()),ri(blocks.size())};
  if(opt==1||opt==2)sel={15,17,18};if(opt==3)sel=ri(2)?vector<int>{10,11,14}:vector<int>{11,7,14};
  if(opt==4)sel={10,13,35,58};if(opt==6)sel={28,0,27};if(opt==8)sel={31,25,26};
  if(ri(4)==0)sel.push_back(ri(blocks.size()));if(ri(7)==0&&sel.size()>2)sel.pop_back();
  vector<int>tag(a.size(),-1);map<int,int> idx;for(int j=0;j<(int)a.size();j++)idx[a[j].id]=j;
  vector<vector<int>> groups;auto grp=[&](const Order&block){vector<int> g;for(int id:block){auto j=idx.find(id);if(j!=idx.end()&&tag[j->second]<0){g.push_back(j->second);tag[j->second]=groups.size();}}
   if(g.empty())return;if(ri(10)==0&&g.size()>1){if(ri(2))reverse(g.begin(),g.end());else rotate(g.begin(),g.begin()+ri(g.size()),g.end());}groups.push_back(move(g));};
  for(int b:sel)grp(blocks[b]);if(!addkeys.empty())grp(addkeys);if(groups.empty())continue;
  vector<int> fixed;for(int j=0;j<(int)a.size();j++)if(tag[j]<0)fixed.push_back(j);
  int fee=135+ri(225),floor=best-(ri(8)==0?1500:680);string tmp=output+"-try";
  int v=chainCore(a,fixed,groups,(1<<groups.size())-1,limit,fee,tmp,floor,0,fixed.size());
  if(v>floor){if(v>best){
    for(auto ext:{".txt",".ord"})filesystem::copy_file(tmp+ext,output+ext,filesystem::copy_options::overwrite_existing);
    best=v;cerr<<it<<" score "<<best<<" variant "<<opt<<"\n";}
   bool fresh=none_of(bank.begin(),bank.end(),[&](auto&t){return t.val==v;});if(fresh){
    int pos=bank.size();if(pos>=16){pos=1+ri(pos-1);if(v<bank[pos].val&&ri(6))continue;}
    string stem=output+"-bank"+to_string(pos);filesystem::copy_file(tmp+".txt",stem+".txt",filesystem::copy_options::overwrite_existing);
    if(pos<(int)bank.size())bank[pos]={v,stem+".txt"};else bank.push_back({v,stem+".txt"});}
  }if(it%150==149)cerr<<it+1<<" best "<<best<<"\n";
 }}
