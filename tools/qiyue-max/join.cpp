// Attach a low-cost, fixed opening to a full incumbent using independent
// western, southern and shopping chains. Every accepted join has legal inputs.
#define QIYUE_FLOAT_LIBRARY
#include "float.cpp"
pair<State,Log> readStart(string f,int cut){ifstream in(f);string line;getline(in,line);getline(in,line);istringstream keys(line);Log l;State s;static Nav blank{};int end=0,low=500;
 while(cut-->0&&getline(in,line)){istringstream row(line);int id;array<int,12>p;if(!(row>>id))break;for(auto &j:p)row>>j;apply(s,id,blank,{s.pos,0,3,0,id<450?gc[id]:216,0},nullptr);if(id>=546)s.treas++;
  s.pos=p[1];s.hp=p[2];s.atk=p[3];s.def=p[4];s.gold=p[5];for(int k=0;k<3;k++)s.k[k]=p[6+k];s.shoe=p[9];s.fly=p[10];s.ev=p[11];low=min(low,s.hp);s.minhp=s.beforeMin=low;l.actions.push_back(id);l.snapshots.push_back(p);end=p[0];}
 string k;while((int)l.keys.size()<end&&keys>>k)l.keys.push_back(k);if(s.hp<=0)throw runtime_error("dead start");return {s,l};}
int main(int ac,char**av){if(ac<7)return 2;init();loadbase();auto [s,hist]=readStart(av[1],stoi(av[3]));auto ref=readPlan(av[2]);rng.seed(stoul(av[4]));int total=stoi(av[5]),width=ac>7?stoi(av[7]):10;string out=av[6];int best=-INF;
 for(int it=0;it<total;it++){
  vector<Action>a;bool used[NT]={};for(auto v:ref){int id=v.id;if(id<450&&!s.done[id]&&!used[id]){used[id]=true;a.push_back(v);}else if(id>=1000){v.id=1000+a.size();a.push_back(v);}}
  auto drop=[&](int id){a.erase(remove_if(a.begin(),a.end(),[&](auto&v){return v.id==id;}),a.end());if(id<NT)used[id]=false;};
  auto add=[&](int id,int anchor){if(used[id]||s.done[id])return;auto p=find_if(a.begin(),a.end(),[&](auto&v){return v.id==anchor;});a.insert(p==a.end()?a.end()-1:p,{id,0,0});used[id]=true;};
  int variant=ri(8);if(variant==1||variant==6)drop(19);if(variant==2||variant==6)drop(65);if(variant==3||variant==6||variant==7){drop(44);add(40,25);}
  if(variant==4){drop(51);add(63,49);}if(variant==5||variant==7)drop(69);if(ri(5)==0)add(42,43);
  if(ri(7)==0)drop(47);if(ri(8)==0)drop(87);
  vector<vector<int>> groups(3);vector<int> spine;map<int,int> index;for(int j=0;j<(int)a.size();j++)index[a[j].id]=j;
  vector<int> tag(a.size(),-1);int west=ri(5),south=ri(4);Order nw,sw;
  if(west==0)nw={65,50,49,19,4,229,3,17,52,64,48,47,51,36,21,20};
  if(west==1)nw={51,36,21,20,19,4,229,3,17,49,50,48,47,64,52,65};
  if(west==2)nw={65,50,49,48,47,3,4,229,17,19,20,21,36,51,52,64};
  if(west==3)nw={63,48,49,19,4,229,3,17,47,50,64,65,51,36,21,52,20};
  if(south==0)sw={199,198,197,213,196,421,211,210,165,151,150,167,168,169,154};
  if(south==1)sw={167,168,165,151,150,210,211,196,421,197,213,198,199,169,154};
  if(south==2)sw={199,198,197,213,196,421,211,165,151,150,210,167,168,169,154};
  auto group=[&](int id,int k){auto x=index.find(id);if(x!=index.end()&&tag[x->second]<0){tag[x->second]=k;groups[k].push_back(x->second);}};
  for(int id:nw)group(id,0);for(int id:sw)group(id,1);
  for(int j=0;j<(int)a.size();j++){int id=a[j].id,p=coordinate(id);if(p<0)continue;
   if(p%15<=6&&p/15<=4)group(id,0);
   else if(p%15<=5&&p/15>=10)group(id,1);}
  Order prior={126,221};if(ri(2))swap(prior[0],prior[1]);Order funding={159,147,162,101},central={94,319,114,110,143,128,96};if(ri(2)){prior.insert(prior.end(),funding.begin(),funding.end());prior.insert(prior.end(),central.begin(),central.end());}
  else{prior.insert(prior.end(),central.begin(),central.begin()+2);prior.insert(prior.end(),funding.begin(),funding.end());prior.insert(prior.end(),central.begin()+2,central.end());}
  if(ri(3)==0)prior={221,126,94,319,159,147,162,101,114,110,143,128,96};
  auto setsp=[&](int id){auto z=index.find(id);if(z!=index.end()&&tag[z->second]<0){tag[z->second]=9;spine.push_back(z->second);}};for(int id:prior)setsp(id);
  for(int j=0;j<(int)a.size();j++)if(tag[j]<0){tag[j]=9;spine.push_back(j);}
  int kneed[3]={-s.k[0],-s.k[1],-s.k[2]};for(auto&v:a){int t=datatype(v.id);if(t>=4&&t<=6)kneed[t-4]++;if(t==18)kneed[1]--;}
  Order kt;for(int k=0;k<3;k++){int id=450+32*k;for(int j=0;j<kneed[k];j++){while(s.done[id])id++;kt.push_back(id++);}}
  shuffle(kt.begin(),kt.end(),rng);for(int id:kt){groups[2].push_back(a.size());a.push_back({id,0,0});}
  groups.erase(remove_if(groups.begin(),groups.end(),[](auto&g){return g.empty();}),groups.end());int fee=155+ri(230);
  int v=chainCore(a,spine,groups,(1<<groups.size())-1,width,fee,out,best,0,spine.size(),&s,&hist);
  if(v>best){best=v;cerr<<it<<" hp "<<v<<" western "<<west<<" southern "<<south<<" doors "<<variant<<"\n";}if(it%60==59)cerr<<"round "<<it+1<<" "<<best<<"\n";
 }
}
